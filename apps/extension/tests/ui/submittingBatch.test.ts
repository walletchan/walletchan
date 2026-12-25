import assert from "node:assert/strict";
import test from "node:test";
import { preparingBatch } from "../../src/components/Activity/submittingBatch";

const batch = { createdAt: 123, chainId: 8453, chainName: "Base", fromAddress: "0xAbC" };

test("a preparing batch only appears for its account and network", () => {
  assert.equal(preparingBatch(batch, "0xabc", undefined, []), batch);
  assert.equal(preparingBatch(batch, "0xdef", 8453, []), null);
  assert.equal(preparingBatch(batch, "0xabc", 1, []), null);
  assert.equal(preparingBatch(null, "0xabc", 8453, []), null);
});

test("the matching worker history row replaces preparation for every payment method", () => {
  const visible = (id: string) => preparingBatch(batch, "0xabc", 8453, [{ id }]);
  assert.equal(visible("cross-dapp-batch-123"), null);
  assert.equal(visible("cross-dapp-batch-123:attempt"), null);
  assert.equal(visible("cross-dapp-batch-1234:attempt"), batch);
});
