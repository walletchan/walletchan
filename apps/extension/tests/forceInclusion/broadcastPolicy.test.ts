import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_RECEIPT_POLL_DURATION_MS,
  receiptDeadline,
  isForceInclusionL2Hash,
  shouldRetainUnobservedBroadcast,
} from "../../src/chrome/forceInclusion/broadcastPolicy";

const L1_HASH = `0x${"1".repeat(64)}`;
const L2_HASH = `0x${"2".repeat(64)}`;

for (const accountType of ["bankr", "privateKey", "seedPhrase"] as const) {
  test(`${accountType} force-inclusion L2 waits for derivation instead of declaring a mempool drop`, () => {
    const tx = {
      accountType,
      forceInclusionMeta: { l1TxHash: L1_HASH },
    };

    assert.equal(isForceInclusionL2Hash(tx, L2_HASH), true);
    assert.equal(shouldRetainUnobservedBroadcast(tx, L2_HASH), true);
    assert.equal(receiptDeadline({ ...tx, createdAt: 0 }, L2_HASH), Infinity);
  });
}

test("ordinary and L1 broadcasts expire 15 minutes after initial publication", () => {
  const forceInclusion = { forceInclusionMeta: { l1TxHash: L1_HASH } };
  assert.equal(isForceInclusionL2Hash(forceInclusion, L1_HASH), false);
  assert.equal(shouldRetainUnobservedBroadcast(forceInclusion, L1_HASH), false);
  assert.equal(
    receiptDeadline({ ...forceInclusion, createdAt: 0 }, L1_HASH),
    DEFAULT_RECEIPT_POLL_DURATION_MS,
  );
  const limit = 15 * 60 * 1000;
  assert.equal(receiptDeadline({ createdAt: 1 }, L2_HASH), limit + 1);
  assert.equal(receiptDeadline({ createdAt: 1, pendingSince: 10 }, L2_HASH), limit + 10);
  assert.equal(receiptDeadline({ createdAt: 1, gasTank: { broadcastAt: 20 } }, L2_HASH), limit + 20);
});
