import assert from "node:assert/strict";
import test from "node:test";
import { syncTokens } from "../../src/components/Rescue/useInventoryBalances";
import { addCustomToken } from "../../src/chrome/customTokenStorage";
import { loadPortfolioTokenCatalog } from "../../src/chrome/portfolio/tokenCatalog";
import { mergeInventory, pickedId, scan, type Inventory, type PickedAsset } from "../../src/components/Rescue/inventoryScan";

test("rescue groups custom, unpriced and hidden assets by chain without changing Home's visibility", async (t) => {
  const owner = "0x" + "ab".repeat(20);
  const contractAddress = "0x" + "cd".repeat(20);
  const custom = "0x" + "ef".repeat(20);
  const store: Record<string, unknown> = { hiddenPortfolioTokens: [{ contractAddress, chainId: 1 }] };
  const previous = Object.getOwnPropertyDescriptor(globalThis, "chrome");
  Object.defineProperty(globalThis, "chrome", {
    configurable: true,
    value: {
      runtime: { sendMessage: async () => [] },
      storage: {
        local: { get: async () => store, set: async (updates: object) => Object.assign(store, updates) },
        sync: { get: async () => ({}) },
      },
    },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "chrome", previous);
    else Reflect.deleteProperty(globalThis, "chrome");
  });
  const metadata = { symbol: "COIN", decimals: 18, name: "Coin" };
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      tokens: [1, 8453].map((chainId) => ({
        chainId,
        ...metadata,
        contractAddress,
        balance: "0.000000000000000001",
        balanceFormatted: "<0.000001",
        priceUsd: 0,
        valueUsd: 0,
      })),
      totalValueUsd: 0,
      defiPositions: [],
    }),
  );
  await addCustomToken({ ...metadata, chainId: 8453, contractAddress });
  await addCustomToken({ ...metadata, chainId: 8453, contractAddress: custom });
  const inventories = await scan(owner);
  const eth = inventories[1]!.rows.filter((row) => row.kind === "erc20");
  const base = inventories[8453]!.rows.filter((row) => row.kind === "erc20");
  assert.equal(eth.length, 1);
  assert.equal(eth[0].hidden, true);
  assert.equal(base.length, 2);
  assert.equal(base[0].unverified, false);
  assert.equal(base[1].unverified, true);
  assert.ok(base.every((row) => row.custom && !row.hidden));
  assert.notEqual(pickedId({ ...eth[0], chainId: 1 }), pickedId({ ...base[0], chainId: 8453 }));
  const more = { ...base[1].info!, chainId: 42161 };
  const updated = syncTokens(inventories, [more, base[1].info!], new Set());
  assert.ok(updated[42161]!.rows.some((row) => row.custom && row.info?.contractAddress === custom));
  assert.equal(updated[8453]!.rows.filter((row) => row.kind === "erc20").length, 2);
  assert.equal(updated[1]!.rows.find((row) => row.kind === "erc20")?.hidden, false);
  assert.equal(inventories[1]!.rows.find((row) => row.kind === "erc20")?.hidden, true);
  const home = await loadPortfolioTokenCatalog(owner, { enrich: false });
  assert.equal(home.tokens.filter((row) => row.contractAddress === contractAddress).length, 1);
  assert.equal(home.tokens.find((row) => row.contractAddress === custom)?.chainId, 8453);
});

test("refresh keeps NFT discoveries and rechecks missing selected tokens without stale amounts", () => {
  const owner = "0x1111111111111111111111111111111111111111";
  const token = "0x2222222222222222222222222222222222222222";
  const nft = { kind: "erc721", token, id: "123" } as const;
  const selected: PickedAsset = {
    kind: "erc20", chainId: 1, id: "0", token,
    info: {
      chainId: 1, contractAddress: token, symbol: "COIN", name: "Coin", decimals: 18,
      balance: "4", balanceFormatted: "4", priceUsd: 2, valueUsd: 8,
    },
  };
  const fresh: Inventory = { owner, chainId: 1, rows: [], positions: [], incomplete: false };
  const current: Inventory = {
    ...fresh, rows: [selected, nft],
  };
  const result = mergeInventory({ 1: current }, { 1: fresh }, [selected])[1]!;
  assert.equal(result.rows[0], nft);
  assert.equal(result.rows[1].unverified, true);
  assert.equal(result.rows[1].info?.valueUsd, 0);
  assert.equal(result.rows[1].info?.balance, "0");
  assert.equal(selected.info?.valueUsd, 8);
  const repeated = mergeInventory({ 1: result }, { 1: { ...fresh, rows: [nft] } }, [])[1]!;
  assert.deepEqual(repeated.rows, [nft]);
  const other = mergeInventory({ 1: current }, { 1: { ...fresh, owner: token } }, [selected])[1]!;
  assert.deepEqual(other.rows, []);
});
