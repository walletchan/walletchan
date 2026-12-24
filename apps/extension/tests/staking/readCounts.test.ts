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
  assert.deepEqual(await readBundleShares([owner, "0x2222222222222222222222222222222222222222"]), [1n, 2n]);
  assert.deepEqual(requests.splice(0), ["0x82ad56cb"]);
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
