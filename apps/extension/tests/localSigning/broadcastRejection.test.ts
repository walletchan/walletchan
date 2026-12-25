import assert from "node:assert/strict";
import test from "node:test";
import { createClient, http, keccak256 } from "viem";
import { broadcastSerializedTransaction, isTransactionBroadcastRejected } from "../../src/chrome/localSigner";

const bytes = "0x02aabb";
const failure = "insufficient funds for gas * price + value: have 320962526311361 want 321814656911361";
const uncertain = { txHash: keccak256(bytes), broadcastUncertain: true };

test("viem's Base rejection bubbles up with safe copy and never retries", async () => {
  let count = 0;
  const client = createClient({ transport: http("https://base.invalid", {
    fetchFn: async (_input, init) => {
      count++;
      const { id } = JSON.parse(String(init?.body));
      return Response.json({ jsonrpc: "2.0", id, error: { code: -32003, message: failure } });
    },
  }) });
  await assert.rejects(broadcastSerializedTransaction(client as any, bytes, {
    chainId: 8453, supportsSyncSend: false,
  }), error => {
    assert.ok(isTransactionBroadcastRejected(error));
    assert.equal(error.message, "Insufficient funds to cover the transaction amount and network fee.");
    assert.equal((error as any).cause.name, "TransactionRejectedRpcError");
    assert.doesNotMatch(JSON.stringify(error), /320962526311361|0x02aabb/);
    return true;
  });
  assert.equal(count, 1);
});

function send(...errors: unknown[]) {
  const client = { request: async () => { throw errors.shift(); } };
  return broadcastSerializedTransaction(client as any, bytes, { chainId: 4326, supportsSyncSend: true });
}

test("sync rejection is terminal, unsupported sync falls back, and lost sync stays uncertain", async () => {
  const rejected = new Error(failure);
  await assert.rejects(send(rejected), isTransactionBroadcastRejected);
  await assert.rejects(send({ code: -32601, message: "Method not found" }, rejected), isTransactionBroadcastRejected);
  assert.deepEqual(await send(new Error("socket closed"), rejected), uncertain);
});

test("only explicit validation failures bubble up, including nested node errors", async () => {
  for (const message of ["intrinsic gas too low", "max fee per gas less than block base fee", "replacement transaction underpriced"]) {
    await assert.rejects(send({ cause: { code: -32000, message } }), isTransactionBroadcastRejected);
  }
  for (const message of ["already known", "nonce too low", "unknown provider error", "timeout: insufficient funds"]) {
    const client = { request: async () => { throw { code: -32003, message }; } };
    assert.deepEqual(await broadcastSerializedTransaction(client as any, bytes, {
      chainId: 8453, supportsSyncSend: false,
    }), uncertain);
  }
});
