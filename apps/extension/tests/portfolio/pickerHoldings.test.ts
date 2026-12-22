import assert from "node:assert/strict";
import test from "node:test";
import { fillMissingHoldingPrices } from "../../src/chrome/portfolio/consumerPolicy";
import { applyBalance } from "../../src/chrome/portfolio/onchainBalanceReads";
import { holdingsCacheKey, rememberHoldingsSnapshot } from "../../src/components/Portfolio/Holdings/cache";
import { loadPickerHoldings } from "../../src/components/Portfolio/Holdings/pickerHoldings";

const owner = "0x00000000000000000000000000000000000000aa";
const aero = {
  chainId: 8453, contractAddress: "0x3f56e0c36d275367b8c502090edf38289b3deaee",
  name: "Aerodrome Finance", symbol: "AERO", decimals: 18,
  balance: "1.2328", balanceFormatted: "1.2328", priceUsd: 0.405, valueUsd: 0.499284,
};

test("a pre-swap catalog and recent receipt use Home's price on the first picker RPC read", async (t) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "chrome");
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "chrome", previous);
    else Reflect.deleteProperty(globalThis, "chrome");
  });
  const storage = {
    recentlyReceivedTokens: { aero: { ...aero, addedAt: Date.now() } },
    hiddenPortfolioTokens: [] as typeof aero[],
  };
  Object.defineProperty(globalThis, "chrome", { configurable: true, value: { storage: {
    local: { get: async () => storage }, sync: { get: async () => ({}) },
  } } });
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ tokens: [], defiPositions: [], totalValueUsd: 0 }));
  rememberHoldingsSnapshot(holdingsCacheKey(owner, "base"), {
    tokens: [aero], defiPositions: [], totalValueUsd: aero.valueUsd, timestamp: Date.now(),
    omittedTokenCount: 0, omittedTokenValueUsd: 0, omittedTokenValueUsdByChain: {},
    customTokenKeys: new Set(), allTokenKeys: new Set(), hiddenTokenKeys: new Set(),
    onchainFetchedTokenKeys: new Set(), rpcIssueChainIds: [], apiUnavailable: false,
  });

  const getRow = async (address = owner, networks = "base") =>
    (await loadPickerHoldings(address, networks)).find(row => row.symbol === "AERO");
  const receipt = await getRow();
  assert.ok(receipt);
  assert.equal(receipt.balance, "0");
  assert.equal(receipt.valueUsd, 0);
  const verified = [{ ...receipt }];
  applyBalance(verified, 0, 1232800000000000000n, receipt);
  assert.equal(verified[0].valueUsd.toFixed(2), "0.50");
  applyBalance(verified, 0, 2000000000000000000n, receipt);
  assert.equal(verified[0].valueUsd, 0.81);
  applyBalance(verified, 0, 0n, receipt);
  assert.equal(verified[0].valueUsd, 0);
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal((await getRow(owner.replace(/aa$/, "bb")))?.priceUsd, 0);
  assert.equal((await getRow(owner, "other-rpc"))?.priceUsd, 0);
  storage.hiddenPortfolioTokens.push(aero);
  assert.equal(await getRow(), undefined);
});

test("picker hints match chain and contract, expire, and never replace a supplied price", () => {
  const snapshot = { tokens: [aero], timestamp: 100 };
  const missing = { ...aero, priceUsd: 0, valueUsd: 0, balance: "2" };
  const rows = [
    { ...missing, contractAddress: missing.contractAddress.toUpperCase() },
    { ...missing, chainId: 1 },
    { ...missing, contractAddress: owner },
    { ...missing, priceUsd: 3, valueUsd: 6 },
  ];
  const result = fillMissingHoldingPrices(rows, snapshot, 200);
  assert.deepEqual(result.map(row => row.valueUsd), [0.81, 0, 0, 6]);
  assert.equal(rows[0].priceUsd, 0);
  assert.equal(fillMissingHoldingPrices(rows, snapshot, 60_100), rows);
  assert.equal(fillMissingHoldingPrices(rows, snapshot, 99), rows);
  assert.equal(fillMissingHoldingPrices(rows, null, 200), rows);
});
