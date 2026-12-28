import assert from "node:assert/strict";
import test from "node:test";
import { getAddress } from "viem";
import {
  PortfolioRequestError,
  type PortfolioResponse,
  type PortfolioToken,
} from "../../src/chrome/portfolio/api";
import { recentChartSnapshots } from "../../src/chrome/portfolio/snapshotHistory";
import { appendPoint, normalizeAddresses } from "../../src/chrome/portfolio/bundles";
import { aggregateBundle, filterBundlePositions, filterBundleTokens } from "../../src/components/Portfolio/Bundle/model";
import {
  refreshMembers,
  type Progress,
  createBundleSession,
} from "../../src/components/Portfolio/Bundle/refresh";

const a = "0x" + "a".repeat(40);
const b = "0x" + "b".repeat(40);
const token = (chainId: number, amount: number, contractAddress = "native"): PortfolioToken => ({
  chainId,
  name: "Ether",
  symbol: "ETH",
  decimals: 18,
  contractAddress,
  balance: String(amount),
  balanceFormatted: "<0.01",
  valueUsd: amount * 10,
  priceUsd: 10,
});
const result = (...tokens: PortfolioToken[]): PortfolioResponse => ({
  tokens,
  defiPositions: [],
  totalValueUsd: 0,
});

test("membership is unique, validated and independent of order and casing", () => {
  assert.deepEqual(normalizeAddresses([b, a, getAddress(a)]), [a, b]);
  assert.throws(() => normalizeAddresses(["0x123"]));
  assert.throws(() => normalizeAddresses([]));
});

test("canonical chains, distinct contracts, signed debt, omitted value and descending owners", () => {
  const first = result(token(1, 2), token(8453, 1), token(1, 1, a));
  first.omittedTokenValueUsd = 3;
  first.defiPositions.push({
    protocol: "Lend",
    name: "Loan",
    type: "Debt",
    chainId: 1,
    valueUsd: -8,
    assets: [],
    rewardAssets: [],
  });
  const model = aggregateBundle(
    new Map([
      [a, first],
      [b, result(token(1, 4, "0x" + "0".repeat(40)), token(1, 3, a))],
    ]),
  );
  assert.equal(model.rows.length, 2);
  assert.equal(model.rows[0].kind, "aggregate");
  assert.equal(model.rows[0].valueUsd, 70);
  assert.equal(model.rows[1].valueUsd, 40);
  assert.equal(model.positions[0].address, a);
  assert.equal(model.total, 105);
  assert.deepEqual(
    model.contributions.get("1-native")?.map((c) => c.address),
    [b, a],
  );
});

test("history is hourly and a stale refresh cannot record under changed membership", () => {
  const items = [{ id: "1", name: "Demo", addresses: [a], history: [] }];
  const next = appendPoint(items, "1", a, -5, 1)!;
  assert.equal(appendPoint(next, "1", b, 100, 4_000_000), undefined);
  assert.equal(appendPoint(next, "1", a, 100, 59_000), undefined);
  assert.equal(appendPoint(next, "1", a, 100, 4_000_000)?.[0].history.length, 2);
  assert.equal(appendPoint(next, "1", a, 100, 9 * 86400000)?.[0].history.length, 2);
});

test("bundle heatmaps retain 400 days while the chart only uses the last eight", () => {
  const day = 86_400_000;
  const now = Date.UTC(2026, 11, 25);
  const history = [401, 400, 399, 20, 20, 20, 19, 19, 8, 8, 1].map((age, i) => ({
    timestamp: now - age * day + (i === 1 ? 0 : i * 3_600_000),
    totalValueUsd: i,
  }));
  const items = [{ id: "1", name: "Bundle", addresses: [a], history }];
  const saved = appendPoint(items, "1", a, 11, now)![0].history;
  assert.deepEqual(saved.map(p => p.totalValueUsd), [1, 2, 3, 5, 7, 8, 9, 10, 11]);
  assert.deepEqual(recentChartSnapshots(saved).map(p => p.totalValueUsd), [8, 9, 10, 11]);
  assert.equal(history.length, 11);
});

test("cache paints first, successes are reused and only failures retry", async () => {
  const recent = createBundleSession();
  const states: Progress[] = [];
  const calls: string[] = [];
  const cached = result(token(1, 1));
  const live = result(token(1, 2));
  const run = () =>
    refreshMembers(
      [a, b],
      new Map([[a, cached], [b, result(token(1, 3))]]),
      recent,
      new AbortController().signal,
      async (address) => {
        calls.push(address);
        if (calls.length === 2) throw Error("offline");
        return live;
      },
      (state) => states.push(state),
      0,
    );
  await run();
  assert.equal(states[0].data.get(a), cached);
  assert.equal(states.at(-1)?.data.get(b), live);
  assert.equal(states.at(-1)?.data.get(a), cached);
  assert.deepEqual(states.at(-1)?.failed, [a]);
  await run();
  assert.deepEqual(calls, [b, a, a]);
  assert.equal(states.at(-1)?.data.get(a), live);
});

test("abort discards late data and 429 stops the queue", async () => {
  for (const cancel of [true, false]) {
    const controller = new AbortController();
    const states: Progress[] = [];
    let calls = 0;
    await refreshMembers(
      [a, b],
      new Map(),
      createBundleSession(),
      controller.signal,
      async () => {
        calls++;
        if (!cancel) throw new PortfolioRequestError(429, "");
        controller.abort();
        return result();
      },
      (state) => states.push(state),
      0,
    );
    assert.equal(calls, 1);
    assert.equal(states.at(-1)?.data.size, 0);
    assert.deepEqual(states.at(-1)?.failed, cancel ? [] : [a, b]);
  }
});

test("one Home cache read respects network scope and expiry", async (t) => {
  const { getPortfolioHoldingsSnapshots } = await import("../../src/chrome/portfolio/holdingsCache");
  const globals = globalThis as Record<string, unknown>;
  const original = globals.chrome;
  t.after(() => {
    if (original === undefined) delete globals.chrome;
    else globals.chrome = original;
  });
  let reads = 0;
  const entry = { ...result(token(1, 2)), timestamp: Date.now() };
  const entries = {
    [a + "|home"]: entry,
    [b + "|other"]: entry,
    [b + "|home"]: { ...entry, timestamp: Date.now() - 25 * 3600000 },
  };
  globals.chrome = {
    storage: {
      local: {
        async get(key: string) {
          reads++;
          assert.equal(key, "portfolioHoldingsCache");
          return { [key]: { version: 4, entries } };
        },
      },
    },
  };
  const cached = await getPortfolioHoldingsSnapshots([a + "|home", b + "|home"]);
  assert.equal(reads, 1);
  assert.deepEqual([...cached.keys()], [a + "|home"]);
});

test("outstanding portfolio requests never overlap", async () => {
  const calls: string[] = [];
  let release!: () => void;
  const first = new Promise<void>((resolve) => {
    release = resolve;
  });
  const finished = refreshMembers(
    [a, b],
    new Map(),
    createBundleSession(),
    new AbortController().signal,
    async (address) => {
      calls.push(address);
      if (address === a) await first;
      return result();
    },
    () => {},
    0,
  );
  await Promise.resolve();
  assert.deepEqual(calls, [a]);
  release();
  await finished;
  assert.deepEqual(calls, [a, b]);
});

test("token treemap preserves USD shares including the long tail and omitted holdings", async () => {
  const { tokenShares, layoutShares } = await import("../../src/components/Portfolio/Bundle/distribution");
  const rows = Array.from({ length: 25 }, (_, i) => ({
    kind: "token" as const, token: token(i + 1, 1), valueUsd: 25 - i,
  }));
  const shares = tokenShares(rows, 5);
  assert.equal(shares.length, 12);
  assert.equal(shares.find(s => s.symbol === "Other")?.valueUsd, 110);
  const tiles = layoutShares(shares);
  for (const t of tiles) {
    assert.ok(Math.abs(t.width * t.height / 10000 - t.valueUsd / 330) < 1e-10);
    assert.ok(t.x >= 0 && t.y >= 0 && t.x + t.width <= 100.001 && t.y + t.height <= 100.001);
  }
  assert.deepEqual(layoutShares([]), []);
});

test("treemap groups each wallet across chains and attributes Other including omitted value", async () => {
  const { tokenShares } = await import("../../src/components/Portfolio/Bundle/distribution");
  const first = result(token(1, 3), token(8453, 2));
  first.omittedTokenValueUsd = 7;
  const second = result(token(1, 4), ...Array.from({ length: 12 }, (_, i) =>
    token(1, 1, "0x" + (i+1).toString(16).padStart(40, "0"))));
  second.omittedTokenValueUsd = 3;
  const model = aggregateBundle(new Map([[b, second], [a, first]]));
  const shares = tokenShares(model.rows, model.omitted, model);
  assert.deepEqual(shares[0].wallets, [{address:a, valueUsd:50}, {address:b, valueUsd:40}]);
  assert.deepEqual(shares.find(s => s.symbol === "Other")?.wallets, [
    {address:b, valueUsd:23}, {address:a, valueUsd:7},
  ]);
  for (const share of shares) {
    assert.equal(share.wallets?.reduce((sum,w) => sum+w.valueUsd,0), share.valueUsd);
  }
});

test("icon sampling ignores transparency, favors the colored mark and preserves text contrast", async () => {
  const { iconColor } = await import("../../src/components/Portfolio/Bundle/iconColor");
  assert.equal(iconColor(new Uint8ClampedArray([255, 0, 0, 0])), undefined);
  const color = iconColor(new Uint8ClampedArray([
    255, 255, 255, 255, 255, 255, 255, 255, 0, 80, 200, 255,
  ]));
  assert.equal(color, "rgb(0, 80, 200)");
  for (const rgb of [[255,255,255], [255,255,0], [0,255,0], [0,0,0]]) {
    const result = iconColor(new Uint8ClampedArray([...rgb,255]))!;
    const [r,g,b] = result.match(/\d+/g)!.map(c => ((Number(c)/255+0.055)/1.055)**2.4);
    const luminance = 0.2126*r+0.7152*g+0.0722*b;
    assert.ok(luminance > 0.04 && 1.05/(luminance+0.05) >= 4.5);
  }
});

test("the wide treemap gives a short ticker room without distorting its allocation", async () => {
  const { layoutShares } = await import("../../src/components/Portfolio/Bundle/distribution");
  const weights = [6950, 1980, 543, 395, 127, 5];
  const tiles = layoutShares(weights.map(valueUsd => ({ symbol: "ABC", valueUsd })), 588 / 240);
  assert.ok(tiles[4].width * 5.88 > 65 && tiles[4].height * 2.4 > 16);
  for (const tile of tiles) assert.ok(Math.abs(tile.width * tile.height - tile.valueUsd) < 1e-8);
});

test("network and token filters keep owners, scoped omissions and whole-bundle history separate", () => {
  const first = result(token(1, 4), token(8453, 1));
  first.omittedTokenValueUsd = 3;
  first.omittedTokenValueUsdByChain = { "8453": 3 };
  const second = result(token(8453, 3));
  const model = aggregateBundle(new Map([[a, first], [b, second]]));
  assert.equal(model.total, 83);
  assert.equal(model.chainTotals.get(8453), 43);
  assert.equal(filterBundleTokens(model, null, " ETH ").rows[0].kind, "aggregate");
  const base = filterBundleTokens(model, 8453, null);
  assert.equal(base.tokenTotal, 43);
  assert.equal(base.rows[0].kind, "token");
  assert.deepEqual(model.contributions.get("8453-native")?.map((owner) => owner.address), [b, a]);
  assert.deepEqual(model.contributions.get("1-native")?.map((owner) => owner.address), [a]);
  assert.equal(filterBundleTokens(model, 8453, "ether").tokenTotal, 40);
  assert.equal(filterBundleTokens(model, 8453, "USDC").tokenTotal, 0);
  assert.equal(model.total, 83);
});

test("position filters combine networks with protocol, type, name and all asset groups", () => {
  const portfolio = result();
  const position = {
    protocol: "Morpho",
    name: "Blue_vault",
    type: "liquidity_pool",
    chainId: 8453,
    valueUsd: -12,
    assets: [token(8453, 1)],
    rewardAssets: [{ ...token(8453, 1), symbol: "OP" }],
    borrowAssets: [{ ...token(8453, 1), symbol: "USDC", name: "USD Coin" }],
  };
  portfolio.defiPositions.push(position, { ...position, chainId: 1, valueUsd: 20 });
  const model = aggregateBundle(new Map([[a, portfolio]]));
  for (const q of ["mOrPh", "blue vault", "Liquidity pool", "ether", "OP", "usdc", " USD Coin "]) {
    const filtered = filterBundlePositions(model, 8453, q);
    assert.equal(filtered.positionTotal, -12, q);
    assert.equal(filtered.positions[0].address, a);
  }
  assert.equal(filterBundlePositions(model, 1, "missing").positions.length, 0);
  assert.equal(filterBundlePositions(model, null, "").positionTotal, 8);
  assert.equal(model.chainTotals.get(8453), -12);
});

test("Zerion and Alchemy each get a fresh 2–2.5 second pause after the response", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1000 });
  const samples = [0, 0.9999];
  t.mock.method(Math, "random", () => samples.shift() ?? 0);
  const calls: number[] = [];
  const pending: number[] = [];
  const run = refreshMembers(
    [a, b, "c"], new Map(), createBundleSession(), new AbortController().signal,
    async (address) => {
      calls.push(Date.now());
      if (address === a) t.mock.timers.tick(4000);
      return { ...result(), source: address === b ? "alchemy" : "zerion" };
    },
    (state) => pending.push(state.pending),
  );
  await Promise.resolve();
  t.mock.timers.tick(1999);
  await Promise.resolve();
  assert.equal(calls.length, 1);
  t.mock.timers.tick(1);
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(calls, [1000, 7000]);
  t.mock.timers.tick(2499);
  await Promise.resolve();
  assert.equal(calls.length, 2);
  t.mock.timers.tick(1);
  await run;
  assert.deepEqual(calls, [1000, 7000, 9500]);
  assert.deepEqual(pending, [3, 2, 1, 0]);
});

test("switching cancels the wait but preserves cooldown, including after a 429", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1000 });
  const session = createBundleSession();
  const controller = new AbortController();
  const calls: string[] = [];
  const fetch = async (address: string) => {
    calls.push(address);
    if (address === b) throw new PortfolioRequestError(429, "");
    return result();
  };
  const run = (signal: AbortSignal) => refreshMembers([a, b], new Map(), session, signal, fetch, () => {});
  const first = run(controller.signal);
  await Promise.resolve();
  controller.abort();
  await first;
  const second = run(new AbortController().signal);
  assert.deepEqual(calls, [a]);
  t.mock.timers.tick(2500);
  await second;
  const retry = run(new AbortController().signal);
  t.mock.timers.tick(29999);
  await Promise.resolve();
  assert.deepEqual(calls, [a, b]);
  t.mock.timers.tick(1);
  await retry;
  assert.deepEqual(calls, [a, b, b]);
});

test("bundle reopen reuses balances for six hours and reload bypasses fresh entries", async (t) => {
  const { readBundleBalances } = await import("../../src/chrome/portfolio/bundleCache");
  const sixHours = 6 * 60 * 60 * 1000;
  const now = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now });
  const globals = globalThis as Record<string, unknown>;
  const original = globals.chrome;
  t.after(() => {
    if (original === undefined) delete globals.chrome;
    else globals.chrome = original;
  });
  const data = result();
  const entries = {
    [a]: { timestamp: now - sixHours + 1, data },
    [b]: { timestamp: now - 60_000, data },
    invalid: { timestamp: now, data: {} },
    future: { timestamp: now + 1, data },
  };
  globals.chrome = { storage: { local: { get: async () => ({ portfolioBundleBalancesV1: entries }) } } };
  const session = createBundleSession();
  session.recent = await readBundleBalances(Object.keys(entries));
  assert.deepEqual([...session.recent.keys()], [a, b]);
  const calls: string[] = [];
  const states: Progress[] = [];
  const run = (force = false) => refreshMembers(
    [a, b], new Map(), session, new AbortController().signal,
    async address => { calls.push(address); return data; },
    state => states.push(state), 0, force,
  );
  await run();
  assert.equal(calls.length, 0);
  assert.equal(states.at(-1)?.fetchedAt, entries[a].timestamp);
  assert.equal(states.at(-1)?.refreshed, false);
  t.mock.timers.tick(1);
  assert.deepEqual([...(await readBundleBalances([a, b])).keys()], [b]);
  await run();
  assert.deepEqual(calls, [a]);
  assert.equal(states.at(-1)?.fetchedAt, entries[b].timestamp);
  await run(true);
  assert.deepEqual(calls, [a, a, b]);
  assert.equal(states.at(-1)?.fetchedAt, now + 1);
});

test("demo charts, contributions and positions use consistent local sample data", async () => {
  const { createDemoBundle } = await import("../../src/components/Portfolio/Bundle/demo");
  const now = Date.now();
  const { model, bundle, names } = createDemoBundle(now);
  for (const address of bundle.addresses) {
    assert.match(address, /^0x[a-f0-9]{40}$/);
    assert.ok(names.has(address));
  }
  assert.deepEqual(bundle.history.at(-1), { timestamp: now, totalValueUsd: model.total });
  assert.ok(model.tokenTotal > 0 && model.positionTotal > 0);
  const { tokenShares } = await import("../../src/components/Portfolio/Bundle/distribution");
  const cards = tokenShares(model.rows, model.omitted, model);
  assert.ok(cards.some(card => card.symbol === "WCHAN" && card.isWchan && card.valueUsd === 1400));
  assert.ok(!cards.some(card => card.symbol === "UNI"));
  const usdc = cards.filter(card => card.symbol === "USDC");
  assert.equal(usdc.length, 1);
  assert.equal(usdc[0].valueUsd, 4350);
  assert.equal(usdc[0].wallets?.length, 3);
  const row = model.rows.find(row => row.kind === "aggregate" && row.symbol === "USDC");
  assert.ok(row?.kind === "aggregate");
  assert.deepEqual(row.tokens.map(token => token.chainId), [1, 42161]);
  assert.ok([...model.contributions.values()].some(owners => owners.length > 1));
  for (const token of model.mergedTokens) assert.match(token.logoUrl!, /^\/((chainIcons|preview-assets)\/|walletchan-icon\.png$)/);
  for (const { position } of model.positions) {
    assert.match(position.protocolLogo!, /^\/preview-assets\//);
    assert.equal(position.siteUrl, undefined);
    const supplied = [...position.assets, ...position.rewardAssets].reduce((sum, a) => sum + a.valueUsd, 0);
    const debt = position.borrowAssets?.reduce((sum, a) => sum + a.valueUsd, 0) ?? 0;
    assert.equal(position.valueUsd, supplied - debt);
  }
});
