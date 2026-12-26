import assert from "node:assert/strict";
import test from "node:test";
import { chartRoute } from "../../src/lib/chartRoute";
import { resolveChart } from "../../src/components/Swap/chartSwap";
import { chartToken } from "../../src/chrome/provider/contentBridge/chartToken";

const address = "0xba5ed0000e1ca9136a695f0a848012a16008b032";
const pool = "0x81c7a2a2c33ea285f062c5ac0c4e3d4ffb2f6fd2588bbd354d0d3af8a58b6337";
const chains = [1, 8453, 4663, 56, 42161, 137, 57073, 143, 999, 10, 130, 43114].map(chainId => ({ chainId, rpcUrl: "https://example.invalid" }));
const buy = { address, symbol: "WCHAN", name: "WalletChan", decimals: 18 };

test("chart routes require a recognized host, network and complete address", () => {
  for (const [path, chain] of [
    [`fomo.family/tokens/base/${address}?ref=a`, 8453],
    [`gmgn.ai/eth/token/ref_${address}`, 1],
    [`www.geckoterminal.com/robinhood/tokens/${address}`, 4663],
    [`app.uniswap.org/explore/tokens/ethereum/${address}`, 1],
  ]) assert.deepEqual(chartRoute("https://" + path), { chainId: chain, id: address, pool: false });
  for (const url of [
    `https://fomo.family.example/tokens/base/${address}`, `https://gmgn.ai/avax/token/${address}`,
    `https://fomo.family/tokens/base/${pool}`, `http://fomo.family/token/${address}`,
    `https://dexscreener.com/base?token=${address}`, `https://fomo.family/token/0x${"0".repeat(40)}`,
  ]) assert.equal(chartRoute(url), undefined);
});

test("a first-group match or conflict stops unscoped lookups", async () => {
  const tab = { id: 1, url: `https://fomo.family/token/${address}` };
  const calls: number[] = [];
  const pending = resolveChart(tab, chains, () => true, async ({ chainId }) => {
    calls.push(chainId);
    if (chainId === 1) throw Error("offline");
    if (chainId === 8453) return buy;
  });
  assert.deepEqual(calls, [1, 8453, 4663, 56]);
  assert.deepEqual(await pending, { chainId: 8453, buy });
  assert.deepEqual(calls, [1, 8453, 4663, 56]);
  calls.length = 0;
  assert.equal(await resolveChart(tab, chains, () => true, async ({ chainId }) => {
    calls.push(chainId);
    return buy;
  }), undefined);
  assert.deepEqual(calls, [1, 8453, 4663, 56]);
});

test("disabled, stale and unrelated networks receive no lookups", async () => {
  const tab = { id: 1, url: `https://fomo.family/tokens/base/${address}` };
  const calls: number[] = [];
  const lookup = async ({ chainId }: { chainId: number }) => { calls.push(chainId); return buy; };
  await resolveChart(tab, [chains[0], chains[2]], () => true, lookup);
  await resolveChart(tab, chains, () => false, lookup);
  assert.deepEqual(calls, []);
  await resolveChart(tab, chains, () => true, lookup);
  assert.deepEqual(calls, [8453]);
});

test("both v4 pool layouts select only the labelled base explorer link", () => {
  const link = (ticker: string, contract: string) => ({
    hostname: "basescan.org", protocol: "https:", pathname: "/token/" + contract,
    closest: () => ({ querySelector: () => ({ textContent: ticker }) }),
    parentElement: { textContent: ticker + "0xBa5...B032HLDEXP", querySelectorAll: () => [] },
  });
  const links = [link("ETH", "0x" + "1".repeat(40)), link("WCHAN", address)];
  const doc = { title: "WCHAN $95,258.00 - WalletChan", querySelectorAll: () => links } as unknown as Document;
  for (const path of ["www.geckoterminal.com/base/pools/", "dexscreener.com/base/"]) {
    const url = new URL("https://" + path + pool);
    assert.equal(chartToken(doc, url), address);
    links.push(link("WCHAN", "0x" + "2".repeat(40)));
    assert.equal(chartToken(doc, url), undefined);
    links.pop();
  }
});

test("code gates catalog and RPC fallback only reads symbol and decimals", async () => {
  const { lookupToken } = await import("../../src/components/Swap/chartSwap");
  const { encodeAbiParameters } = await import("viem");
  const originalFetch = globalThis.fetch;
  const originalChrome = globalThis.chrome;
  const calls: string[] = [];
  let code = "0x";
  let rows: unknown[] = [];
  Object.assign(globalThis, { chrome: { runtime: { sendMessage: async (msg: {type: string}) => {
    calls.push(msg.type);
    return { success: true, data: { rows } };
  } } } });
  globalThis.fetch = async (input, init) => {
    assert.equal(new URL(String(input)).hostname, "example.invalid");
    const { method, id, params } = JSON.parse(String(init?.body));
    calls.push(method === "eth_call" ? params[0].data : method);
    const result = method === "eth_getCode" ? code : params[0].data === "0x95d89b41"
      ? encodeAbiParameters([{ type: "string" }], ["WCHAN"])
      : encodeAbiParameters([{ type: "uint8" }], [18]);
    return Response.json({ jsonrpc: "2.0", id, result });
  };
  try {
    assert.equal(await lookupToken(chains[1], address), undefined);
    assert.deepEqual(calls.splice(0), ["eth_getCode"]);
    code = "0x6000";
    rows = [{ ...buy, logoURI: "/walletchan-icon.png" }];
    assert.deepEqual(await lookupToken(chains[1], address), rows[0]);
    assert.deepEqual(calls.splice(0), ["eth_getCode", "fetchSwapTokenList"]);
    rows = [];
    assert.deepEqual(await lookupToken(chains[1], address), { ...buy, name: "WCHAN" });
    assert.deepEqual(calls, ["eth_getCode", "fetchSwapTokenList", "0x95d89b41", "0x313ce567"]);
  } finally {
    globalThis.fetch = originalFetch;
    Object.assign(globalThis, { chrome: originalChrome });
  }
});

test("pool lookup targets only the current top frame and never probes the LP contract", async () => {
  const originalChrome = globalThis.chrome;
  const calls: unknown[][] = [];
  const tab = { id: 8, url: "https://dexscreener.com/base/0x" + "a".repeat(40) };
  let current = true;
  Object.assign(globalThis, { chrome: { tabs: { sendMessage: async (...args: unknown[]) => {
    calls.push(args);
    return address;
  } } } });
  const lookup = async ({ chainId }: { chainId: number }, token: string) => {
    calls.push([chainId, token]);
    return buy;
  };
  try {
    await resolveChart(tab, [chains[0]], () => current, lookup);
    assert.deepEqual(calls, []);
    assert.deepEqual(await resolveChart(tab, chains, () => current, lookup), { chainId: 8453, buy });
    assert.deepEqual(calls, [
      [8, { type: "readChartToken", url: tab.url }, { frameId: 0 }], [8453, address],
    ]);
    calls.length = 0;
    const pending = resolveChart(tab, chains, () => current, lookup);
    current = false;
    assert.equal(await pending, undefined);
    assert.equal(calls.length, 1);
  } finally {
    Object.assign(globalThis, { chrome: originalChrome });
  }
});

test("chart logos request large CoinGecko assets with the exact thumbnail as fallback", async () => {
  const { chartLogoSources } = await import("../../src/constants/externalUrls");
  for (const host of ["assets.coingecko.com", "coin-images.coingecko.com"]) {
    const root = `https://${host}/coins/images/102173408`;
    const original = root + "/thumb/token-256.png?1795885634";
    assert.deepEqual(chartLogoSources(original), {
      logoUrl: root + "/large/token-256.png?1795885634", fallbackLogoUrl: original,
    });
  }
  for (const logoUrl of [undefined, "/walletchan-icon.png",
    "https://assets.coingecko.com.example/coins/images/1/thumb/x.png",
    "https://assets.coingecko.com/coins/images/1/large/x.png?redirect=/thumb/"]) {
    assert.deepEqual(chartLogoSources(logoUrl), { logoUrl });
  }
});

test("Birdeye reads token paths and legacy chain queries without probing unsupported networks", () => {
  for (const [path, chainId] of [
    [`base/token/${address}`, 8453],
    [`ethereum/token/${address}`, 1],
    [`token/${address}?chain=base`, 8453],
  ]) {
    assert.deepEqual(chartRoute("https://birdeye.so/" + path), { chainId, id: address, pool: false });
  }
  for (const path of [
    `birdeye.so/optimism/token/${address}`, `birdeye.so/token/${address}?chain=solana`,
    `birdeye.so/base/token/${address}?chain=ethereum`, `birdeye.so/base/token/${pool}`,
    `axiom.trade/t/${address}?chain=base`, `bankr.bot/trade?out=${address}`, `clanker.world/clanker/${address}`,
  ]) assert.equal(chartRoute("https://" + path), undefined);
});

const logos = "https://www.dextools.io/resources/tokens/logos/";
function dexPage(...sources: string[]) {
  return { querySelectorAll(selector: string) {
    assert.equal(selector, ".pair-header__logo img");
    return sources.map(src => ({ src }));
  } } as unknown as Document;
}

test("DEXTools extracts the chart token from either header logo layout, never from the pool", () => {
  const pair = "0x3d5d143381916280ff91407febeb52f2b60f33cf";
  const aero = "0x940181a94a35a4569e4529a3cdfb74e38fd98631";
  const logo = logos + "3/base/" + aero + ".png?1696530564";
  const url = new URL("https://www.dextools.io/app/base/pair-explorer/" + pair);
  assert.equal(chartToken(dexPage(logo, "https://www.dextools.io/resources/chains/med/base.png"), url), aero);
  assert.equal(chartToken(dexPage(logo), new URL(url.href.replace(pair, pool))), aero);
  const eth = new URL("https://www.dextools.io/app/en/ether/pair-explorer/" + pair);
  assert.equal(chartToken(dexPage(logos + "ether/" + address + ".jpg"), eth), address);
  assert.equal(chartToken(dexPage(logo), eth), undefined);
  for (const source of [logo.replace(aero, pair), logo.replace("base", "bsc"),
    logo.replace("dextools.io", "dextools.io.example"), logo.replace("https:", "http:"),
    logo.replace(aero, pool), logo.replace(aero, "0x" + "0".repeat(40))]) {
    assert.equal(chartToken(dexPage(source), url), undefined);
  }
  assert.equal(chartToken(dexPage(), url), undefined);
  assert.equal(chartToken(dexPage(logo, logo.replace(aero, address)), url), undefined);
});

test("Birdeye Terminal B20 and DEXTools MIGGLES resolve only their Base contract", async () => {
  const birdeye = "https://birdeyeterminal.com/base/token/0xB2002bfCFb99eaE5f66704c1BA9A20320AD9BB29?tab=trades&trades_layout=table";
  const dex = new URL("https://www.dextools.io/app/token/miggles");
  const miggles = "0xb1a03eda10342529bbf8eb700a06c60441fef25d";
  const logo = logos + "base/" + miggles + ".jpg?1741542226514";
  const doc = dexPage(logo);
  assert.deepEqual(chartToken(doc, dex), { address: miggles, chainId: 8453 });
  assert.equal(chartToken(dexPage(logo, logo.replace(miggles, address)), dex), undefined);
  const original = globalThis.chrome;
  const seen: unknown[] = [];
  const lookup = async ({ chainId }: {chainId: number}, contract: string) => {
    seen.push([chainId, contract]);
    return { ...buy, address: contract };
  };
  try {
    Object.assign(globalThis, { chrome: { tabs: { sendMessage: async () => chartToken(doc, dex) } } });
    for (const url of [birdeye, dex.href]) {
      await resolveChart({ id: 1, url }, chains, () => true, lookup);
      await resolveChart({ id: 1, url }, [chains[0], chains[2]], () => true, lookup);
    }
    assert.deepEqual(seen, [[8453, "0xb2002bfcfb99eae5f66704c1ba9a20320ad9bb29"], [8453, miggles]]);
  } finally { Object.assign(globalThis, { chrome: original }); }
});

test("reopening hours later shows cached metadata only for the same tab, page, contract and RPC", async t => {
  const original = globalThis.chrome;
  const tab = { id: 1, url: "https://dexscreener.com/base/" + pool + "?view=chart" };
  const data: Record<string, any> = {};
  let token = address;
  const session = {
    get: async () => data,
    set: async (items: object) => { Object.assign(data, JSON.parse(JSON.stringify(items))); },
    remove: async (key: string) => { delete data[key]; },
  };
  Object.assign(globalThis, { chrome: { storage: { session }, tabs: { sendMessage: async () => token } } });
  const hit = { chainId: 8453, buy };
  const nextTurn = () => new Promise<void>(resolve => setImmediate(resolve));
  try {
    const cached: unknown[] = [];
    const show = (value: unknown) => { cached.push(value); };
    const current = () => true;
    const initial = await resolveChart(tab, chains, current, async () => buy, show);
    assert.deepEqual(initial, hit);
    assert.deepEqual(cached, []);
    assert.ok(data.lastChartSuggestion);
    assert.doesNotMatch(JSON.stringify(data), /dexscreener|example.invalid|view=chart/);
    const later = Date.now() + 8 * 60 * 60 * 1000;
    t.mock.method(Date, "now", () => later);
    const refreshed = { ...buy, symbol: "UPDATED" };
    const reopening = resolveChart(tab, chains, current, async () => {
      await nextTurn();
      return refreshed;
    }, show);
    assert.deepEqual(await reopening, { chainId: 8453, buy: refreshed });
    assert.deepEqual(cached, [hit]);
    cached.length = 0;
    const miss = async (page = tab, networks = chains) => {
      let valid = true;
      const pending = resolveChart(page, networks, () => valid, async () => {
        await nextTurn();
        valid = false;
        return buy;
      }, show);
      await pending;
      assert.deepEqual(cached, []);
    };
    await miss({ ...tab, id: 2 });
    await miss({ ...tab, url: tab.url + "&subpage=holders" });
    await miss(tab, [{ ...chains[1], rpcUrl: "https://other.invalid" }]);
    await miss(tab, [chains[0]]);
    token = "0x" + "4".repeat(40);
    await miss();
    token = address;
    assert.equal(await resolveChart(tab, chains, current, async () => undefined, show), undefined);
    await nextTurn();
    assert.equal(data.lastChartSuggestion, undefined);
  } finally { Object.assign(globalThis, { chrome: original }); }
});

test("late session reads cannot override fresh results or restore dismissed charts", async () => {
  const original = globalThis.chrome;
  const tab = { id: 1, url: "https://fomo.family/tokens/base/" + address };
  let data = {};
  let release!: () => void;
  const session = {
    get: async () => data,
    set: async (value: object) => { data = value; },
  };
  Object.assign(globalThis, { chrome: { storage: { session } } });
  try {
    const cached: unknown[] = [];
    const show = (value: unknown) => { cached.push(value); };
    let valid = true;
    const refresh = () => resolveChart(tab, chains, () => valid, async () => buy, show);
    await refresh();
    session.get = () => new Promise(resolve => { release = () => resolve(data); });
    await refresh();
    release();
    await new Promise(resolve => setImmediate(resolve));
    const pending = refresh();
    valid = false;
    release();
    assert.equal(await pending, undefined);
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(cached, []);
    session.get = async () => { throw Error("session unavailable"); };
    valid = true;
    assert.deepEqual(await refresh(), { chainId: 8453, buy });
  } finally { Object.assign(globalThis, { chrome: original }); }
});
