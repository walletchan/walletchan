import assert from "node:assert/strict";
import test from "node:test";
import { chartToken } from "../../src/chrome/provider/contentBridge/chartToken";
import { resolveChart } from "../../src/components/Swap/chartSwap";
import { chartChainIds, chartRoute } from "../../src/lib/chartRoute";

const token = "0x7297968ffb753dd12e4f6b1f18d9865c76707fc2";
const pool = "0x" + "1".repeat(40);
const chains = chartChainIds.map(chainId => ({ chainId, rpcUrl: "https://example.invalid" }));
const networks = [
  [56, "bsc", "BNB Smart Chain", "bscscan.com"],
  [42161, "arbitrum", "Arbitrum One", "arbiscan.io"],
  [137, "polygon_pos", "Polygon POS", "polygonscan.com"],
  [57073, "ink", "Ink", "explorer.inkonchain.com"],
  [143, "monad", "Monad", "monadscan.com"],
  [999, "hyperevm", "HyperEVM", "hyperevmscan.io"],
] as const;

test("explicit chart networks run one lookup when enabled and none when disabled", async () => {
  assert.deepEqual(chartChainIds, [1, 8453, 4663, ...networks.map(([id]) => id)]);
  for (const [id, slug] of networks) {
    const tab = { id: 7, url: `https://www.geckoterminal.com/${slug}/tokens/${token}` };
    const calls: unknown[] = [];
    const lookup = async (chain: {chainId: number}, address: string, known?: boolean) => {
      calls.push([chain.chainId, address, known]);
      return undefined;
    };
    await resolveChart(tab, chains, () => true, lookup);
    await resolveChart(tab, chains.filter(c => c.chainId !== id), () => true, lookup);
    assert.deepEqual(calls, [[id, token, true]]);
    assert.equal(chartRoute(`https://fomo.family/tokens/${id}/${token}`)?.chainId, id);
  }
  for (const [slug, id] of [["arb", 42161], ["bsc", 56], ["polygon", 137], ["matic", 137]] as const) {
    assert.equal(chartRoute(`https://dex.coinmarketcap.com/token/${slug}/${token}/`)?.chainId, id);
  }
  for (const slug of ["optimism", "unichain", "avalanche", "10", "130", "43114"]) {
    assert.equal(chartRoute(`https://dexscreener.com/${slug}/${pool}`), undefined);
  }
});

test("pool and market pages identify each explicit chain from its explorer or contract row", () => {
  for (const [chainId, slug, alt, host] of networks) {
    const link = Object.assign(new URL(`https://${host}/token/${token}`), {
      closest: () => ({ querySelector: () => ({ textContent: "TEST" }) }),
    });
    const row = { textContent: "0x729...707fc2", attributes: [{ name: "data-address", value: token }],
      getElementsByTagName: () => [], querySelectorAll: () => [] };
    const doc = { title: "TEST / WETH", querySelector: () => null, querySelectorAll: (selector: string) =>
      selector.startsWith("img") ? [{ alt, parentElement: row }] : [link] } as unknown as Document;
    assert.equal(chartToken(doc, new URL(`https://www.geckoterminal.com/${slug}/pools/${pool}`)), token);
    for (const path of ["coinmarketcap.com/currencies/test/", "www.coingecko.com/en/coins/test"]) {
      assert.deepEqual(chartToken(doc, new URL("https://" + path)), { chainId, address: token });
    }
  }
});

test("catalog lookup overlaps the single RPC check, but a catalog hit cannot bypass missing code", async () => {
  const original = globalThis.chrome;
  const originalFetch = globalThis.fetch;
  const requests: string[] = [];
  let release!: () => void;
  const blocked = new Promise<void>(resolve => { release = resolve; });
  globalThis.fetch = async (_, init) => {
    const { method, id } = JSON.parse(String(init?.body));
    requests.push(method);
    await blocked;
    return Response.json({ jsonrpc: "2.0", id, result: "0x" });
  };
  Object.assign(globalThis, { chrome: { runtime: { sendMessage: async (message: { chainId: number }) => {
    requests.push("catalog-" + message.chainId);
    return { data: { rows: [{ address: token, symbol: "TEST", decimals: 18 }] } };
  } } } });
  try {
    const result = resolveChart({ id: 1, url: "https://gmgn.ai/bsc/token/" + token }, chains, () => true);
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(requests.sort(), ["catalog-56", "eth_getCode"]);
    release();
    assert.equal(await result, undefined);
  } finally {
    release();
    globalThis.fetch = originalFetch;
    Object.assign(globalThis, { chrome: original });
  }
});

test("unscoped charts wait for the entire first group before checking all five remaining chains together", async () => {
  const calls: number[] = [];
  let releaseFirst!: () => void;
  let releaseSecond!: () => void;
  const first = new Promise<void>(resolve => { releaseFirst = resolve; });
  const second = new Promise<void>(resolve => { releaseSecond = resolve; });
  const tab = { id: 1, url: "https://fomo.family/token/" + token };
  const buy = { address: token, symbol: "TEST", name: "Test", decimals: 18 };
  const pending = resolveChart(tab, chains, () => true, async ({ chainId }) => {
    calls.push(chainId);
    if (chainId === 56) await first;
    if (chainId === 42161) await second;
    if (chainId === 137) return buy;
  });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls, [1, 8453, 4663, 56]);
  releaseFirst();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls.slice(4).sort((a, b) => a - b), [137, 143, 999, 42161, 57073]);
  releaseSecond();
  assert.deepEqual(await pending, { chainId: 137, buy });
});

test("unscoped charts skip disabled networks and stop before the second group on navigation", async () => {
  const tab = { id: 1, url: "https://birdeye.so/token/" + token };
  const calls: number[] = [];
  const lookup = async ({ chainId }: { chainId: number }) => { calls.push(chainId); };
  await resolveChart(tab, chains.filter(c => c.chainId === 137), () => true, lookup);
  assert.deepEqual(calls.splice(0), [137]);
  let current = true;
  const pending = resolveChart(tab, chains, () => current, lookup);
  current = false;
  assert.equal(await pending, undefined);
  assert.deepEqual(calls, [1, 8453, 4663, 56]);
});
