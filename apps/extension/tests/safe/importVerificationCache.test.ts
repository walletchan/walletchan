import { snapshot } from "./snapshot";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  clearSafeImportVerificationsForTests,
  registerSafeImportVerification,
  resolveSafeImportVerifications,
} from "../../src/chrome/safe/importVerificationCache";

afterEach(clearSafeImportVerificationsForTests);

test("Safe import verification receipts return only background-registered state", () => {
  const address = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" as const;
  const verificationId = registerSafeImportVerification({
    address,
    snapshots: [snapshot(8453)],
  });

  const verified = resolveSafeImportVerifications({
    verificationIds: [verificationId],
    address,
    chainIds: [8453],
  });
  assert.equal(verified.address, address);
  assert.deepEqual(verified.snapshots.map((item) => item.chainId), [8453]);
});

test("Safe import verification receipts reject mismatched addresses and chains", () => {
  const address = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" as const;
  const verificationId = registerSafeImportVerification({
    address,
    snapshots: [snapshot(8453)],
  });

  assert.throws(() => resolveSafeImportVerifications({
    verificationIds: [verificationId],
    address: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    chainIds: [8453],
  }), /verification expired/i);
  assert.throws(() => resolveSafeImportVerifications({
    verificationIds: [verificationId],
    address,
    chainIds: [1],
  }), /verification expired/i);
});
