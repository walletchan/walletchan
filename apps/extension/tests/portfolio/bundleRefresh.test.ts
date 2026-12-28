import assert from "node:assert/strict";
import test from "node:test";
import { appendPoint, readBundles } from "../../src/chrome/portfolio/bundles";
import type { PortfolioResponse } from "../../src/chrome/portfolio/api";
import { aggregateBundle } from "../../src/components/Portfolio/Bundle/model";
import { bundleBalance, createBundleSession, rankMembers, refreshMembers, type Progress } from "../../src/components/Portfolio/Bundle/refresh";

function holdings(valueUsd: number): PortfolioResponse {
  return {
    tokens: [{
      chainId: 1, symbol: "ETH", name: "Ether", decimals: 18, contractAddress: "native",
      balance: "1", balanceFormatted: "1", priceUsd: valueUsd, valueUsd,
    }],
    defiPositions: [],
    totalValueUsd: 999, // The raw API total can include hidden tokens.
  };
}

test("forced refresh counts only successful members, even when all rows have cached data", async () => {
  const session = createBundleSession();
  const addresses = ["a", "b", "c"];
  for (const address of addresses) session.recent.set(address, { data: holdings(100), timestamp: Date.now() });
  const states: Progress[] = [];
  const first = holdings(30);
  first.omittedTokenValueUsd = 2;
  first.defiPositions.push({
    protocol: "Lend", name: "Debt", type: "Debt", chainId: 1, valueUsd: -8, assets: [], rewardAssets: [],
  });
  const run = (force: true | string[]) => refreshMembers(
    addresses, new Map(), session, new AbortController().signal,
    async address => {
      if (address === "a") return first;
      if (address === "b" && force === true) throw Error("offline");
      return holdings(40);
    },
    progress => states.push(progress), 0, force,
  );
  await run(true);
  const headline = (s: Progress) => bundleBalance(s, aggregateBundle(s.data).total, 300);
  assert.deepEqual(states.map(headline), [300, 300, 300, 300]);
  assert.deepEqual(states.map(s => s.subtotal), [0, 24, 24, 64]);
  assert.equal(aggregateBundle(states[1].data).total, 224);
  assert.deepEqual(states.at(-1)?.failed, ["b"]);

  states.length = 0;
  await run(["b"]);
  assert.deepEqual(states.map(headline), [300, 104]);
  assert.deepEqual(states.map(s => s.subtotal), [64, 104]);
  assert.equal(states[1].subtotal, aggregateBundle(states[1].data).total);
});

test("the first partial response cannot replace a saved zero or fill an empty headline", async () => {
  const states: Progress[] = [];
  await refreshMembers(["a", "b"], new Map(), createBundleSession(), new AbortController().signal,
    async () => holdings(10), progress => states.push(progress), 0);
  for (const snapshot of [undefined, 0, -12]) {
    assert.deepEqual(states.map(s => bundleBalance(s, aggregateBundle(s.data).total, snapshot)),
      [snapshot ?? 0, snapshot ?? 0, 20]);
  }
});

test("a complete pass ranks net holdings for cold reopen, independently of the hourly chart", async (t) => {
  const addresses = ["1", "2", "3"].map(n => "0x" + n.repeat(40));
  const [a, b, c] = addresses;
  const data = new Map([[a, holdings(100)], [b, holdings(50)], [c, holdings(25)]]);
  data.get(a)!.defiPositions.push({
    protocol: "Lend", name: "Loan", type: "Debt", chainId: 1, valueUsd: -120, assets: [], rewardAssets: [],
  });
  data.get(c)!.omittedTokenValueUsd = 40;
  const ranking = rankMembers(addresses, data);
  assert.deepEqual(ranking, [c, b, a]);
  const globals = globalThis as Record<string, unknown>;
  const original = globals.chrome;
  t.after(() => {
    if (original === undefined) delete globals.chrome;
    else globals.chrome = original;
  });
  let stored = [{ id: "id", name: "Test", addresses, history: [{ timestamp: 1, totalValueUsd: 80 }] }];
  globals.chrome = { storage: { local: { get: async () => ({ portfolioBundlesV1: stored }) } } };
  const legacy = await readBundles();
  assert.equal(legacy[0].refreshOrder, undefined);
  stored = appendPoint(legacy, "id", addresses.join(), 95, 5000, ranking)!;
  const [reopened] = await readBundles();
  assert.deepEqual(reopened.history, legacy[0].history);
  assert.deepEqual(reopened.addresses, [a, b, c]);
  const calls: string[] = [];
  const subtotals: number[] = [];
  await refreshMembers(reopened.addresses, new Map(), createBundleSession(), new AbortController().signal,
    async address => { calls.push(address); return data.get(address)!; },
    state => subtotals.push(state.subtotal), 0, false, reopened.refreshOrder);
  assert.deepEqual(calls, [c, b, a]);
  assert.deepEqual(subtotals, [0, 65, 115, 95]);
  assert.equal(appendPoint(stored, "id", addresses.join(), 95, 6000, ranking), undefined);
  assert.equal(appendPoint(stored, "id", b, 95, 6000, [b]), undefined);
});

test("ranking only reorders pending members and cannot inject, repeat or drop a request", async () => {
  const session = createBundleSession();
  session.recent.set("b", { timestamp: Date.now(), data: holdings(40) });
  const calls: string[] = [];
  await refreshMembers(["a", "b", "c"], new Map(), session, new AbortController().signal,
    async address => { calls.push(address); return holdings(5); },
    () => {}, 0, false, ["other", "b", "c", "c"]);
  assert.deepEqual(calls, ["c", "a"]);
});
