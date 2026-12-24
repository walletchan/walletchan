import { bundleQueue, recentReads } from "../../src/chrome/staking/bundleRpc";
import assert from "node:assert/strict";
import test from "node:test";
import { decodeFunctionData, encodeAbiParameters, multicall3Abi, toHex, toFunctionSelector } from "viem";
import { getWchanStakingState, readBundleShares } from "../../src/chrome/staking/contractReads";
import { clearShares, readShares, rememberShares } from "../../src/components/Staking/hooks/rankBalance";

const owner = "0x1111111111111111111111111111111111111111";

test("Base staking reads use one RPC per snapshot, rank or preview and do not fan out on 429", async t => {
  const oldChrome = globalThis.chrome, oldFetch = globalThis.fetch;
  t.after(() => { globalThis.chrome = oldChrome; globalThis.fetch = oldFetch; });
  globalThis.chrome = { storage: {
    sync: { get: async () => ({ networksInfo: { Base: { chainId: 8453, rpcUrl: "https://staking.example" } } }) },
    local: { get: async () => ({}) },
  } } as unknown as typeof chrome;
  const requests: string[] = [];
  let mode = "ok";
  globalThis.fetch = async (_, init) => {
    const { id, params: [tx] } = JSON.parse(String(init?.body));
    const selector = tx.data.slice(0, 10);
    requests.push(selector);
    if (mode === "limited") return new Response("busy", { status: 429 });
    let result = toHex(10n, { size: 32 });
    if (selector === "0x82ad56cb") {
      const decoded = decodeFunctionData({ abi: multicall3Abi, data: tx.data });
      if (decoded.functionName !== "aggregate3") throw new Error("Unexpected batch");
      result = mode === "no-contract" ? "0x" : encodeAbiParameters(
        [{ type: "tuple[]", components: [{ type: "bool" }, { type: "bytes" }] }],
        [decoded.args[0].map((_, i) => [true, toHex(BigInt(i + 1), { size: 32 })] as const)],
      );
    }
    return Response.json({ jsonrpc: "2.0", id, result });
  };
  const snapshot = { wchanBalance: "1", stakedBalance: "2", allowance: "3", penaltyBps: "4",
    lastDepositTimestamp: "5", earnedWeth: "6", previewAmount: null };
  assert.deepEqual(await getWchanStakingState({ owner }), snapshot);
  assert.deepEqual(await getWchanStakingState({ owner, previewAmount: "123" }), { ...snapshot, previewAmount: "7" });
  assert.deepEqual(requests.splice(0), ["0x82ad56cb", "0x82ad56cb"]);
  assert.deepEqual(await getWchanStakingState({ owner, balanceOnly: true }), { stakedBalance: "10" });
  for (const previewMode of ["stake", "unstake"]) {
    assert.deepEqual(await getWchanStakingState({ owner, previewMode, previewAmount: "123", previewOnly: true }),
      { previewAmount: "10" });
  }
  assert.deepEqual(requests.splice(0), ["0x70a08231", toFunctionSelector("previewDeposit(uint256)"),
    toFunctionSelector("previewRedeemNet(uint256,address)")]);
  mode = "no-contract";
  assert.equal((await getWchanStakingState({ owner }) as typeof snapshot).earnedWeth, "10");
  assert.equal(requests.splice(0).length, 7);
  mode = "limited";
  await assert.rejects(getWchanStakingState({ owner }));
  assert.deepEqual(requests, ["0x82ad56cb"]);
});

test("rank reads share pending and recent results, expire, and respect newer snapshots and account changes", async t => {
  const original = globalThis.chrome;
  t.after(() => { clearShares(); globalThis.chrome = original; });
  let now = 1000;
  t.mock.method(Date, "now", () => now);
  const replies: Array<(value: unknown) => void> = [];
  globalThis.chrome = { runtime: { sendMessage: (_: unknown, cb: (value: unknown) => void) => replies.push(cb) } } as unknown as typeof chrome;
  const first = readShares(owner), second = readShares(owner);
  assert.equal(replies.length, 1);
  replies[0]({ success: true, data: { stakedBalance: "0" } });
  assert.deepEqual(await Promise.all([first, second, readShares(owner)]), [0n, 0n, 0n]);
  now += 30_000;
  const expired = readShares(owner);
  rememberShares(owner, 42n);
  replies[1]({ success: true, data: { stakedBalance: "2" } });
  assert.equal(await expired, 42n);
  assert.equal(await readShares(owner), 42n);
  const other = readShares("another owner");
  clearShares();
  replies[2]({ success: true, data: { stakedBalance: "99" } });
  assert.equal(await other, null);
  const retry = readShares(owner);
  replies[3]({ success: false });
  assert.equal(await retry, null);
});

test("bundle reads isolate each owner, coalesce concurrent calls and pause the queue on HTTP 429", async t => {
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  const url = "https://bundle.example";
  const other = "0x2222222222222222222222222222222222222222";
  const seen: string[] = [];
  const times: number[] = [];
  globalThis.fetch = async (input, init) => {
    const { id, method, params: [tx] } = JSON.parse(String(init?.body));
    assert.equal(method, "eth_call");
    assert.match(tx.data, /^0x70a082310{24}[a-f0-9]{40}$/);
    seen.push("0x" + tx.data.slice(-40));
    times.push(Date.now());
    if (seen.length === 3) return new Response("limited", { status: 429 });
    return Response.json({ jsonrpc: "2.0", id, result: toHex(10n, { size: 32 }) });
  };
  const read = () => readBundleShares(url, owner);
  assert.deepEqual(await Promise.all([read(), read(), readBundleShares(url, other)]), [10n, 10n, 10n]);
  assert.equal(await read(), 10n);
  assert.deepEqual(seen, [owner, other]);
  assert.ok(times[1] - times[0] >= 480);
  const limited = "https://limited.example";
  const results = await Promise.allSettled([readBundleShares(limited, owner), readBundleShares(limited, other)]);
  assert.deepEqual(results.map(r => r.status), ["rejected", "rejected"]);
  await assert.rejects(readBundleShares(limited, owner));
  assert.deepEqual(seen, [owner, other, owner]);
});

test("expired bundle results fail closed and failed reads do not poison the cache", async t => {
  let now = 1000;
  t.mock.method(Date, "now", () => now);
  const cached = recentReads<bigint>(60_000);
  assert.equal(await cached(owner, async () => 9n), 9n);
  now += 59_999;
  assert.equal(await cached(owner, async () => 1n), 9n);
  now++;
  await assert.rejects(cached(owner, async () => { throw Error("offline"); }), /offline/);
  assert.equal(await cached(owner, async () => 0n), 0n);
});

test("JSON-RPC rate limits block other bundle checks until cooldown ends", async t => {
  let now = 1000;
  t.mock.method(Date, "now", () => now);
  const run = bundleQueue();
  let calls = 0;
  const read = async () => ++calls;
  await assert.rejects(run(async () => { throw Object.assign(Error("limit"), { code: -32005 }); }));
  now += 59_999;
  await assert.rejects(run(read), /rate limiting/);
  assert.equal(calls, 0);
  now++;
  assert.equal(await run(read), 1);
});
