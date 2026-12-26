import { createChromeStorageHarness } from "../helpers/chromeStorageHarness";
import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";

const harness = createChromeStorageHarness();
const store: Record<string, any> = harness.stores.local;
test.after(harness.restore);

const binding = await import("../../src/chrome/bankr/credentialBinding");
const txStorage = await import("../../src/chrome/requests/pendingTxStorage");
const signatureStorage = await import("../../src/chrome/requests/pendingSignatureStorage");
const batchStorage = await import("../../src/chrome/requests/pendingBatchTxStorage");
const lifecycle = await import("../../src/chrome/requests/pendingRequestLifecycle");

const credentialA = {
  ciphertext: "AAAAAAAAAAAAAAAAAAAAAA==",
  iv: "AAAAAAAAAAAAAAAA",
  salt: "",
};
const credentialB = {
  ciphertext: "AQAAAAAAAAAAAAAAAAAAAA==",
  iv: "AQAAAAAAAAAAAAAA",
  salt: "",
};
const legacyCredential = {
  ciphertext: "AgAAAAAAAAAAAAAAAAAAAA==",
  iv: "AgAAAAAAAAAAAAAA",
  salt: "AAAAAAAAAAAAAAAAAAAAAA==",
};

function base(id: string) {
  return {
    id,
    origin: "internal:security-test",
    favicon: null,
    chainName: "Ethereum",
    timestamp: Date.now(),
    accountId: "bankr-1",
    accountAddress: "0x0000000000000000000000000000000000000001",
    accountType: "bankr" as const,
    trustedInternal: true as const,
  };
}

beforeEach(() => {
  for (const key of Object.keys(store)) delete store[key];
  store.encryptedApiKeyVault = structuredClone(credentialA);
});

test("all Bankr signer prompt families bind to the persisted credential generation", async () => {
  await txStorage.savePendingTxRequest({
    ...base("tx-bound"),
    tx: {
      from: "0x0000000000000000000000000000000000000001",
      to: "0x0000000000000000000000000000000000000002",
      value: "0x0",
      data: "0x",
      chainId: 1,
    },
  });
  await signatureStorage.savePendingSignatureRequest({
    ...base("sig-bound"),
    signature: { method: "personal_sign", params: [], chainId: 1 },
  });
  await batchStorage.savePendingBatchTxRequest({
    ...base("batch-bound"),
    chainId: 1,
    params: { version: "2.0.0", chainId: "0x1", calls: [] },
  });

  const pending = [
    ["transaction", store.pendingTxRequests[0]],
    ["signature", store.pendingSignatureRequests[0]],
    ["batchTransaction", store.pendingBatchTxRequests[0]],
  ] as const;
  const originalTag = await binding.getCurrentBankrCredentialTag();
  assert.match(originalTag ?? "", /^[0-9a-f]{64}$/);
  assert.deepEqual(
    pending.map(([, request]) => request.bankrCredentialTag),
    [originalTag, originalTag, originalTag],
  );

  for (const [kind, request] of pending) {
    assert.deepEqual(
      await lifecycle.validatePendingRequestAuthorization(kind, request),
      { authorized: true },
    );
  }

  // Simulate a successful credential rotation. The plaintext is deliberately
  // irrelevant: a fresh AES-GCM IV creates a new security generation.
  store.encryptedApiKeyVault = structuredClone(credentialB);
  assert.notEqual(await binding.getCurrentBankrCredentialTag(), originalTag);
  for (const [kind, request] of pending) {
    const result = await lifecycle.validatePendingRequestAuthorization(
      kind,
      request,
    );
    assert.equal(result.authorized, false);
    if (!result.authorized) assert.match(result.error, /credential changed/i);
  }
});

test("legacy and malformed credential states fail safely", async () => {
  const oldPending = { ...base("pre-upgrade") };
  const oldResult = await lifecycle.validatePendingRequestAuthorization(
    "transaction",
    oldPending,
  );
  assert.equal(oldResult.authorized, false);

  // A malformed vault-form record is authoritative; a stale legacy record
  // must never be accepted as fallback after migration.
  store.encryptedApiKeyVault = { ...credentialA, iv: "not-base64" };
  store.encryptedApiKey = structuredClone(legacyCredential);
  assert.equal(await binding.getCurrentBankrCredentialTag(), null);
  await assert.rejects(
    txStorage.savePendingTxRequest({
      ...base("malformed"),
      tx: {
        from: "0x0000000000000000000000000000000000000001",
        to: "0x0000000000000000000000000000000000000002",
        value: "0x0",
        data: "0x",
        chainId: 1,
      },
    }),
    /credential is unavailable/i,
  );

  delete store.encryptedApiKeyVault;
  const legacyTag = await binding.getCurrentBankrCredentialTag();
  assert.match(legacyTag ?? "", /^[0-9a-f]{64}$/);
});

test("an already-bound request cannot be retargeted to another credential generation", async () => {
  await assert.rejects(
    txStorage.savePendingTxRequest({
      ...base("reject-stale-tag"),
      bankrCredentialTag: "f".repeat(64),
      tx: {
        from: "0x0000000000000000000000000000000000000001",
        to: "0x0000000000000000000000000000000000000002",
        value: "0x0",
        data: "0x",
        chainId: 1,
      },
    }),
    /credential changed/i,
  );
  assert.equal(store.pendingTxRequests, undefined);
});
