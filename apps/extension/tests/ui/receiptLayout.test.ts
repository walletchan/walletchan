import assert from "node:assert/strict";
import test from "node:test";
import { estimatedRows, matchesReceipt } from "../../src/app/receiptLayout";

test("receipt placeholders match only the reviewed request and network", () => {
  const layout = { id: "batch", chainId: 8453 };
  assert.ok(matchesReceipt(layout, "batch", 8453));
  assert.ok(!matchesReceipt(layout, "batch", 1));
  assert.ok(!matchesReceipt(layout, "batch:0", 8453));
  assert.ok(!matchesReceipt(null, "batch", 8453));
  const cross = { ...layout, id: "cross-dapp-batch-123" };
  assert.ok(matchesReceipt(cross, "cross-dapp-batch-123:attempt", 8453));
  assert.ok(!matchesReceipt(cross, "cross-dapp-batch-1234:attempt", 8453));
});

test("a swap reserves grouped rows without carrying amounts or failed simulations", () => {
  const swap = {
    txSuccess: true,
    nativeChange: { direction: "out" },
    tokenChanges: ["0xAb", "0xab"].map(address => ({ address, direction: "in" })),
  };
  const rows = (input: unknown) => estimatedRows(input as Parameters<typeof estimatedRows>[0]);
  assert.deepEqual(rows(swap), [1, 1]);
  assert.deepEqual(rows({ ...swap, simulationFailed: true }), []);
  assert.deepEqual(rows({ ...swap, txSuccess: false }), []);
  assert.deepEqual(rows(null), []);
  assert.deepEqual(rows({ ...swap, tokenChanges: Array.from({ length: 20 }, (_, address) =>
    ({ direction: "in", address: String(address) })) }), [1, 4]);
});
