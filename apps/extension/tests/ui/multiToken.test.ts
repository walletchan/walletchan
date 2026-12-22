import assert from "node:assert/strict";
import test from "node:test";
import { amountIssue, assetKey, balanceSlider, createInputAsset, groupByNetwork, impact, isFunded, portion, sharesSymbol, totalGasUsd, totalOutput, units } from "../../src/components/MultiToken/model";
import type { PortfolioToken } from "../../src/chrome/portfolio/api";

const token: PortfolioToken = {
  chainId: 8453, contractAddress: "0x" + "ab".repeat(20), name: "USD Coin",
  symbol: "USDC", decimals: 6, balance: "9007199254740993.000001",
  balanceFormatted: "9P", valueUsd: 0, priceUsd: 1,
};

test("preselected pay tokens use picker portions only when no amount was entered", () => {
  const eth = { ...token, contractAddress: "native", decimals: 18, balance: "1" };
  assert.equal(createInputAsset(token).amount, token.balance);
  assert.equal(createInputAsset(eth).amount, "0.95");
  assert.equal(createInputAsset(eth, "0.123456789012345678").amount, "0.123456789012345678");
  assert.equal(createInputAsset(token, "").amount, "");
});

test("decimal entry never rounds into a transfer or loses a base unit", () => {
  assert.equal(portion(token, 100), token.balance);
  assert.equal(units(token.balance, 6), 9007199254740993000001n);
  for (const amount of ["-1", "1.0000001", "1e3", ".", "", "1,2", "1.2.3", "0", "9".repeat(80)]) {
    assert.ok(amountIssue({ token, amount }), amount);
  }
  assert.equal(amountIssue({ token, amount: ".000001" }), null);
  assert.equal(amountIssue({ token, amount: "9007199254740993.000002" }), "Insufficient balance");
  const native = { ...token, contractAddress: "native", decimals: 18, balance: "1.000000000000000001" };
  assert.equal(portion(native, 95), "0.95");
  assert.equal(amountIssue({ token: native, amount: native.balance }), "Leave some for gas");
  assert.equal(isFunded({ ...token, contractAddress: "0x" + "0".repeat(40) }), false);
  assert.equal(isFunded({ ...token, balance: "0" }), false);
});

test("percentage sliders round-trip exact portions, including low precision balances", () => {
  for (const asset of [token, { ...token, decimals: 0, balance: "101" },
    { ...token, contractAddress: "native", decimals: 18, balance: "1.000000000000000001" }]) {
    const slider = balanceSlider({ token: asset, amount: "" });
    assert.equal(slider.max, asset.contractAddress === "native" ? 95 : 100);
    for (let i = 0; i <= slider.max; i++) {
      const amount = slider.amountAt(i);
      assert.equal(units(amount, asset.decimals), units(asset.balance, asset.decimals) * BigInt(i) / 100n);
      assert.equal(balanceSlider({ token: asset, amount }).position, i);
    }
  }
  const whole = balanceSlider({ token: { ...token, decimals: 0, balance: "3" }, amount: "1" });
  assert.equal(whole.max, 3);
  assert.equal(whole.label, "33%");
  assert.equal(whole.discretePercent?.(2), 67);
  assert.equal(whole.amountAt(2), "2");
  assert.equal(balanceSlider({ token, amount: "0.000001" }).label, "<1%");
  assert.equal(balanceSlider({ token, amount: "9007199254740993" }).label, ">99%");
  assert.equal(balanceSlider({ token, amount: token.balance }).label, "100%");
});

test("network grouping preserves review order, including tokens sharing a symbol or contract", () => {
  const otherChain = { ...token, chainId: 1 };
  const otherAsset = { ...token, contractAddress: "0x" + "cc".repeat(20) };
  assert.equal(sharesSymbol(token, otherChain), false);
  assert.equal(sharesSymbol(token, { ...otherAsset, symbol: "usdc" }), true);
  assert.notEqual(assetKey(token), assetKey(otherChain));
  assert.notEqual(assetKey(token), assetKey(otherAsset));
  assert.equal(assetKey(token), assetKey({ ...token, contractAddress: token.contractAddress.toUpperCase() }));
  const rows = [token, otherChain, otherAsset].map((token) => ({ token, amount: "1" }));
  const groups = groupByNetwork(rows);
  assert.deepEqual([...groups.keys()], [8453, 1]);
  assert.deepEqual(groups.get(8453), [rows[0], rows[2]]);
  assert.deepEqual(groups.get(1), [rows[1]]);
});

test("gas summary adds unrounded USD costs only when every network is priced", () => {
  assert.equal(totalGasUsd([0.004, 0.004]), 0.008);
  assert.equal(totalGasUsd([0, 0]), 0);
  for (const missing of [null, undefined, NaN, Infinity, -1]) {
    assert.equal(totalGasUsd([0.1, missing]), null);
  }
  assert.equal(totalGasUsd([]), null);
});

test("output aggregation stays exact and a small high-loss order remains detectable", () => {
  const output = { chainId: 1, info: token, address: token.contractAddress, price: 1, slippageBps: 100 };
  assert.equal(totalOutput([{ buyAmount: "9007199254740993000001" }, { buyAmount: "19" }]),
    "9007199254740993000020");
  assert.equal(impact({ token, amount: "1" }, "500000", output), 50);
  assert.equal(impact({ token, amount: "1" }, "500000", { ...output, price: 0 }), null);
});

test("firm approvals stay with each swap or bridge and batch once per source network", async () => {
  const { createServer } = await import("vite");
  const { fileURLToPath } = await import("node:url");
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const server = await createServer({
    define: { __WALLETCHAN_GRIDPLUS_ENABLED__: "true" },
    root, configFile: false, server: { middlewareMode: true, hmr: false },
    optimizeDeps: { noDiscovery: true }, resolve: { alias: { "@": root + "src" } },
    plugins: [{
      name: "multi-token-test",
      enforce: "pre",
      resolveId(source) {
        if (source.endsWith("/chrome/portfolio/onchainBalances")) return "\0balances";
        if (source === "@/chrome/batchTxHandlers") return "\0batch";
      },
      load(id) {
        if (id === "\0balances") return `export const fetchOnchainBalances = async (_, tokens) => ({
          tokens, verifiedTokenKeys: new Set(tokens.map(t => t.chainId + "-" + t.contractAddress.toLowerCase())),
        });`;
        if (id === "\0batch") return 'export { encodeBatchCalls } from "/src/chrome/batch/batchTxEncoding.ts";';
      },
    }],
  });
  const original = globalThis.chrome;
  try {
    const { prepare } = await server.ssrLoadModule("/src/components/MultiToken/prepare.ts");
    const { pinRescueQuote, checkPinnedRoutes } = await server.ssrLoadModule("/src/chrome/transactions/swaps/rescueQuotes.ts");
    const recipient = "0x" + "44".repeat(20);
    const fromAddress = "0x" + "11".repeat(20);
    const spender = "0x" + "88".repeat(20);
    const destination = "0x" + "22".repeat(20);
    const other = { ...token, contractAddress: "0x" + "cc".repeat(20), symbol: "DAI" };
    const items = [token, { ...token, chainId: 1 }, other].map((token) => ({ token, amount: "1.25" }));
    const reads: number[] = [];
    let badRoute = false;
    let localValue = "0";
    let bridgeValue = "0";
    let expiresAt: number | undefined;
    Object.assign(globalThis, { chrome: { runtime: { sendMessage(message: any, callback: (result: any) => void) {
      const ok = (value: object) => {
        if (message.rescue && "data" in value) {
          assert.equal(message.receiverAddress ?? message.recipient, recipient);
          return callback({ success: true, data: pinRescueQuote(message, value.data) });
        }
        return callback({ success: true, ...value });
      };
      switch (message.type) {
        case "getDelegationStatus":
          reads.push(message.chainId);
          if (message.accountId === "grid-off") return ok({ delegate: null, needsAuthorization: false });
          return ok({ delegate: spender, needsAuthorization: true });
        case "getTokenBalanceWei": return ok({ balance: "5000000" });
        case "checkTokenAllowance": return ok({ allowance: "0" });
        case "fetchSwapQuote": return ok({ data: {
          sellAmount: message.sellAmount, buyAmount: "1200000", minBuyAmount: "1100000",
          sellToken: message.sellToken, buyToken: message.buyToken, issues: { allowance: { spender } },
          transaction: { to: spender, data: "0x12345678", value: localValue, gas: "200000" },
        } });
        case "fetchBridgeQuote": return ok({ data: { result: { manualRoutes: [{
          quoteId: message.inputToken, expiresAt, output: { amount: "1200000", minAmountOut: "1100000",
            token: { address: destination, chainId: 1, decimals: 6 } },
          approvalData: /^0xe{40}$/i.test(message.inputToken) ? null : { amount: message.inputAmount, tokenAddress: badRoute ? spender : message.inputToken, spenderAddress: spender },
          txData: { to: spender, chainId: message.originChainId, data: message.rescue ? "0x12345678" + recipient.slice(2) : "0xabcd", value: bridgeValue },
        }] } } });
        default: throw Error("Unexpected message " + message.type);
      }
    } } } });
    const options = {
      items, prices: [{}, { indicative: { issues: {} } }, {}], recipient: null,
      output: { chainId: 1, address: destination, info: token, price: 1, slippageBps: 100 },
      signer: { fromAddress, accountId: "local", accountType: "privateKey" },
      network: String, toast: () => assert.fail("unexpected error"),
    };
    const { groups } = await prepare(options);
    assert.deepEqual(reads.sort(), [1, 8453]);
    assert.deepEqual(groups.map((g: any) => g.chainId), [8453, 1]);
    assert.ok(groups.every((g: any) => g.batchTx.to === fromAddress && g.delegation.needsAuth));
    assert.deepEqual(groups[0].transactions.map((t: any) => t.tx.to), [
      token.contractAddress, spender, other.contractAddress, spender,
    ]);
    for (const group of groups) {
      assert.ok(group.transactions.every((t: any) => t.tx.chainId === group.chainId));
      assert.ok(group.transactions[0].tx.data.startsWith("0x095ea7b3"));
      assert.equal(BigInt("0x" + group.transactions[0].tx.data.slice(-64)), 1250000n);
    }
    const { buildSwapBatchPlan } = await server.ssrLoadModule("/src/components/Swap/swapBatchPlan.ts");
    for (const accountId of ["grid-off", "grid-on"]) {
      const signer = { fromAddress, accountId, accountType: "gridplus" };
      const swap = await buildSwapBatchPlan({ ...signer, chainId: 1, transactions: groups[1].transactions });
      const multiSwap = await prepare({ ...options, signer });
      const multiSend = await prepare({ ...options, signer, items: [items[0], items[2]], output: null, recipient });
      assert.equal(multiSend.groups[0].transactions.length, 2);
      for (const plan of [swap, ...multiSwap.groups, ...multiSend.groups]) {
        assert.equal(!!plan.batchTx, accountId === "grid-on");
        assert.equal(!!plan.delegation?.needsAuth, accountId === "grid-on");
      }
    }
    const previousReads = reads.length;
    const rescueItems = items.map(item => ({ ...item, token: {
      ...item.token, chainId: item.token.chainId === 8453 ? 56 : item.token.chainId,
    } }));
    const sponsored = await prepare({ ...options, items: rescueItems, recipient, rescue: true });
    assert.equal(reads.length, previousReads, "rescue bypasses ordinary delegation staging");
    for (const group of sponsored.groups) {
      assert.equal(group.batchTx, null);
      assert.equal(group.delegation, null);
      assert.ok(group.transactions.every((entry: any) => entry.reviewExpiresAt === sponsored.expiresAt));
      checkPinnedRoutes(group.transactions);
      assert.equal(group.transactions.at(-1).rescueOutput.recipient, recipient);
    }
    await assert.rejects(prepare({ ...options, items: [items[0], items[0]] }), /amounts/);
    for (const accountType of ["impersonator", "safe", "safeBunker"]) {
      await assert.rejects(prepare({ ...options, signer: { ...options.signer, accountType } }), /signing account/);
    }
    localValue = "1";
    await assert.rejects(prepare(options), /transaction value/);
    const native = items.map(({ token }, i) => i === 1
      ? { token: { ...token, contractAddress: "native", decimals: 18 }, amount: "0.5" }
      : items[i]);
    for (const value of ["510000000000000000", "499999999999999999", "-1", "0x1" + "0".repeat(64)]) {
      localValue = value;
      await assert.rejects(prepare({ ...options, items: native }), /value/);
    }
    localValue = "500000000000000000";
    const valid = await prepare({ ...options, items: native });
    assert.equal(BigInt(valid.groups[1].transactions[0].tx.value), BigInt(localValue));
    localValue = "0";
    bridgeValue = "123";
    expiresAt = Date.now() + 12000;
    assert.equal((await prepare(options)).expiresAt, expiresAt);
    expiresAt = Date.now() - 1;
    await assert.rejects(prepare(options), /quote expired/);
    expiresAt = undefined;
    bridgeValue = "-1";
    await assert.rejects(prepare(options), /value/);
    bridgeValue = "0";
    const eth = { ...token, contractAddress: "native", decimals: 18 };
    const bridging = { ...options, items: [{token:eth,amount:"0.5"},items[1],items[2]] };
    bridgeValue = "499999999999999999";
    await assert.rejects(prepare(bridging), /transaction value/);
    bridgeValue = "501000000000000000";
    await prepare(bridging);
    badRoute = true;
    await assert.rejects(prepare(options), /approval or network/);
  } finally {
    Object.assign(globalThis, { chrome: original });
    await server.close();
  }
});
