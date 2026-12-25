import assert from "node:assert/strict";
import test from "node:test";
import { executePreparedSwap, submittedActionId } from "../../src/components/Swap/executePreparedSwap";

test("post-submission details select the requested action and avoid skipped steps", () => {
  assert.equal(submittedActionId({ success: true, txIds: ["approval", "bridge"] }), "bridge");
  assert.equal(submittedActionId({ success: true, txIds: ["atomic"] }), "atomic");
  assert.equal(submittedActionId({ success: true, txIds: ["approval"], error: "Device rejected next step" }), "approval");
  assert.equal(submittedActionId({ success: true, txIds: ["approval", "skipped"], error: "Uncertain" }), undefined);
  assert.equal(submittedActionId({ success: false, txIds: ["rejected"] }), undefined);
  assert.equal(submittedActionId({ success: true }), undefined);
});

test("a Gas Tank swap opens the worker-owned history ID only after acceptance", async (t) => {
  const original = globalThis.chrome;
  t.after(() => { globalThis.chrome = original; });
  let accepted = false;
  globalThis.chrome = { runtime: { sendMessage: async () => ({ success: accepted, txIds: ["worker-id"] }) } } as unknown as typeof chrome;
  const options = {
    transactions: [], accountLock: { accountId: "wallet", fromAddress: "0x1234" },
    gasTankQuoteId: "q", feePaymentRequestId: "review-id", feePaymentToken: "native",
    chainId: 8453, chainName: "Base", toast: () => {},
  } as unknown as Parameters<typeof executePreparedSwap>[0];
  assert.equal(await executePreparedSwap(options), false);
  accepted = true;
  assert.deepEqual(await executePreparedSwap(options), {txId:"worker-id"});
});
