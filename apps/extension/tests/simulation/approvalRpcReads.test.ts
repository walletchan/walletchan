import assert from "node:assert/strict";
import test from "node:test";
import { encodeAbiParameters, encodeFunctionData, toHex } from "viem";
import { PERMIT2_ABI } from "../../src/chrome/simulation/approvalAbis";
import { simulateApprovalChanges } from "../../src/chrome/simulation/approvalSimulation";
import { PERMIT2_ADDRESS } from "../../src/chrome/simulation/constants";
import { encodeApproveCalldata } from "../../src/lib/erc20Approve";

test("only Permit2 expiry needs a timestamp, both kinds retain pinned allowance checks", async t => {
  const oldChrome = globalThis.chrome, oldFetch = globalThis.fetch;
  t.after(() => { globalThis.chrome = oldChrome; globalThis.fetch = oldFetch; });
  globalThis.chrome = { storage: { sync: { get: async () => ({
    networksInfo: { Ethereum: { chainId: 1, rpcUrl: "https://approvals.example" } },
  }) } } } as unknown as typeof chrome;
  const token = "0x1111111111111111111111111111111111111111";
  const owner = "0x2222222222222222222222222222222222222222";
  const spender = "0x3333333333333333333333333333333333333333";
  for (const permit of [false, true]) {
    const seen: string[] = [];
    const allowance = permit ? encodeAbiParameters(
      [{ type: "uint160" }, { type: "uint48" }, { type: "uint48" }], [10n, 100, 0],
    ) : toHex(10n, { size: 32 });
    globalThis.fetch = async (_, init) => {
      const { id, method, params } = JSON.parse(String(init?.body));
      seen.push(method + ":" + params[method === "eth_getBlockByNumber" ? 0 : 1]);
      const result = method === "eth_getBlockByNumber" ? { number: "0x7b", timestamp: "0x50" }
        : method === "eth_simulateV1" ? [{ calls: [{ status: "0x1" }, { status: "0x1", returnData: allowance }] }]
        : encodeAbiParameters(
          [{ type: "tuple[]", components: [{ type: "bool" }, { type: "bytes" }] }],
          [[[true, allowance]]],
        );
      return Response.json({ id, jsonrpc: "2.0", result });
    };
    const call = permit ? {
      to: PERMIT2_ADDRESS,
      data: encodeFunctionData({ abi: PERMIT2_ABI, functionName: "approve", args: [token, spender, 10n, 100] }),
    } : { to: token, data: encodeApproveCalldata(spender, 10n) };
    const review = await simulateApprovalChanges([call], owner, 1, {
      blockNumber: 123n, callResults: [{ status: "0x1", logs: [] }],
    }, { includeResidualApprovals: false });
    assert.deepEqual(seen.sort(), ["eth_call:0x7b", "eth_simulateV1:0x7b",
      ...(permit ? ["eth_getBlockByNumber:0x7b"] : [])].sort());
    assert.equal(review.approvalDetectionIncomplete, false);
    assert.deepEqual(review.approvalChanges, []);
  }
});
