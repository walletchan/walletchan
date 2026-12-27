import assert from "node:assert/strict";
import test from "node:test";
import { decodeFunctionData, encodeFunctionData, encodeFunctionResult, type Hex, type PublicClient } from "viem";

import { PERMIT2_ABI } from "../../src/chrome/simulation/approvalAbis";
import { createApprovalProjectionPromise } from "../../src/chrome/simulation/approvalAttachment";
import { projectStaticApprovalFallback } from "../../src/chrome/simulation/approvalFallback";
import { discoverApprovalIntents } from "../../src/chrome/simulation/approvalIntents";
import { MAX_APPROVAL_DECODE_CALLS, PERMIT2_ADDRESS } from "../../src/chrome/simulation/constants";
import { ALLOWANCE_BATCH_SIMULATOR_ABI as abi } from "../../src/chrome/simulation/residualApprovalSimulatorAbis";
import { encodeApproveCalldata } from "../../src/lib/erc20Approve";

const token = "0x1111111111111111111111111111111111111111";
const owner = "0x2222222222222222222222222222222222222222";
const spender = "0x3333333333333333333333333333333333333333";
const approve = { to: token, data: encodeApproveCalldata(spender, 10n) };
const swap = { to: spender, data: "0x12345678", value: "0x12" };
const permit = {
  to: PERMIT2_ADDRESS,
  data: encodeFunctionData({ abi: PERMIT2_ABI, functionName: "approve", args: [token, spender, 20n, 100] }),
};
const encode = (result: [boolean, boolean[], bigint[], boolean[], bigint[]]) =>
  encodeFunctionResult({ abi, functionName: "simulateBatchAllowances", result });

test("missing eth_simulateV1 replays the exact atomic sequence at a pinned block without Multicall3", async t => {
  const originalChrome = globalThis.chrome;
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.chrome = originalChrome; globalThis.fetch = originalFetch; });
  const rpcUrl = "https://approval-fallback.example";
  globalThis.chrome = { storage: { sync: { get: async () => ({
    networksInfo: { Ethereum: { chainId: 1, rpcUrl } },
  }) } } } as unknown as typeof chrome;
  const requests: string[] = [];
  let replay: [{ from: string; to: string; data: Hex }, string, Record<string, { code: string }>] | undefined;
  globalThis.fetch = async (url, init) => {
    const { method, params, id } = JSON.parse(String(init?.body));
    requests.push(method);
    assert.equal(new URL(String(url)).origin, rpcUrl);
    if (method === "eth_simulateV1") {
      return Response.json({ id, jsonrpc: "2.0", error: { code: -32601, message: "method not found" } });
    }
    if (method === "eth_call") replay = params;
    const result = method === "eth_blockNumber" ? "0x7b" : encode([true, [true], [0n], [true], [0n]]);
    return Response.json({ id, jsonrpc: "2.0", result });
  };

  const review = await createApprovalProjectionPromise([approve, swap], owner, 1, { allowAtomicFallback: true });
  assert.deepEqual(requests, ["eth_blockNumber", "eth_simulateV1", "eth_blockNumber", "eth_call"]);
  assert.ok(replay);
  const [tx, block, overrides] = replay;
  assert.equal(block, "0x7b");
  assert.equal(tx.from, owner);
  assert.equal(tx.to, owner);
  assert.deepEqual(Object.keys(overrides), [owner]);
  assert.ok(overrides[owner].code);
  assert.deepEqual(decodeFunctionData({ abi, data: tx.data }).args, [
    [{ ...approve, value: 0n }, { ...swap, value: 18n }],
    [{ token, spender }],
  ]);
  assert.deepEqual(review.approvalChanges, []);
  assert.deepEqual(review.residualApprovals, []);
  assert.equal(review.approvalDetectionIncomplete, true);
});

test("mixed readbacks verify only complete pairs and keep Permit2 and missing pre-state visible", async () => {
  const calls = [approve, approve, permit, { to: spender, data: encodeApproveCalldata(token, 9n) }];
  const client = {
    getBlockNumber: async () => 123n,
    call: async () => ({ data: encode([true, [true, false], [1n, 0n], [true, true], [4n, 0n]]) }),
  } as unknown as PublicClient;
  const rows = await projectStaticApprovalFallback(client, calls, owner, discoverApprovalIntents(calls, owner).intents);
  assert.deepEqual(rows.map(row => [row.system, row.verification, row.previousAmount, row.remainingAmount]), [
    ["erc20", "verified", "1", "4"],
    ["permit2", "unverified", null, null],
    ["erc20", "unverified", null, null],
  ]);
});

test("unavailable, malformed, reverted and failed readbacks never clear the warning", async () => {
  const { intents } = discoverApprovalIntents([approve], owner);
  for (const data of [
    undefined, "0x12", encode([false, [true], [0n], [true], [0n]]),
    encode([true, [true], [0n], [false], [0n]]),
    encode([true, [true], [0n], [true], []]),
  ]) {
    const client = {
      getBlockNumber: async () => 123n,
      call: async () => {
        if (!data) throw new Error("unsupported overrides");
        return { data };
      },
    } as unknown as PublicClient;
    const rows = await projectStaticApprovalFallback(client, [approve], owner, intents);
    assert.deepEqual(rows.map(row => [row.verification, row.remainingAmount]), [["unverified", null]]);
  }
});

test("skip replay for self calls, malformed or oversized sequences and Permit2-only requests", async () => {
  let reads = 0;
  const client = { getBlockNumber: async () => { reads++; return 123n; } } as unknown as PublicClient;
  for (const calls of [
    [approve, { to: owner }], [approve, { data: "0x" }], [approve, { ...swap, data: "0x123" }],
    [approve, ...Array(MAX_APPROVAL_DECODE_CALLS).fill(swap)], [permit],
  ]) {
    const rows = await projectStaticApprovalFallback(client, calls, owner, discoverApprovalIntents(calls, owner).intents);
    assert.deepEqual(rows.map(row => row.verification), ["unverified"]);
  }
  assert.equal(reads, 0);
});
