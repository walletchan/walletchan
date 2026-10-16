import assert from "node:assert/strict";
import test from "node:test";
import { assertFreshGridPlusOnboarding, getGridPlusSetup } from "../../src/chrome/gridplus/setupAuthorization";
import { gridPlusSetups, gridPlusOnboardingDocuments, disconnectGridPlusOnboardingDocument } from "../../src/chrome/gridplus/transientState";
import { getAuthCeremonyEpoch, invalidateAuthCeremonies } from "../../src/chrome/authTransition";
import { clearInMemoryAuthCache } from "../../src/chrome/sessionCache";

test("fresh onboarding tickets reject existing/partial wallets, other documents, expiry, lock and replay", async (t) => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "chrome");
  let stored: Record<string, unknown> = {};
  let closeDuringRead = false;
  Object.defineProperty(globalThis, "chrome", { configurable: true, value: { storage: { local: { get: async () => {
    if (closeDuringRead) disconnectGridPlusOnboardingDocument("document-1");
    return structuredClone(stored);
  } }, sync: { get: async () => ({ autoLockTimeout: 0 }) } } } });
  t.after(() => { clearInMemoryAuthCache(); gridPlusOnboardingDocuments.clear(); if (descriptor) Object.defineProperty(globalThis, "chrome", descriptor); else Reflect.deleteProperty(globalThis, "chrome"); });
  clearInMemoryAuthCache();
  await assert.rejects(assertFreshGridPlusOnboarding("document-1"), /closed/);
  gridPlusOnboardingDocuments.add("document-1");
  await assertFreshGridPlusOnboarding("document-1");
  for (const record of [{ accounts: [{ type: "ledger" }] }, { encryptedVaultKeyMaster: {} }, { pkVault: {} }, { gridplusPairings: {} }, { onboardingInitialization: {} }]) {
    stored = record;
    await assert.rejects(assertFreshGridPlusOnboarding("document-1"), /empty wallet/);
  }
  stored = {};
  const seed = () => { gridPlusOnboardingDocuments.add("document-1"); gridPlusSetups.set("pairing-1", {
    owner: "document-1", onboardingOwner: "document-1", onboarding: true,
    epoch: getAuthCeremonyEpoch(), expiresAt: Date.now() + 30_000,
    credential: {} as never, client: {} as never,
  }); };
  seed(); assert.ok(await getGridPlusSetup("pairing-1", "document-1"));
  await assert.rejects(getGridPlusSetup("pairing-1", "document-2"), /expired/);
  gridPlusSetups.get("pairing-1")!.expiresAt = 0;
  await assert.rejects(getGridPlusSetup("pairing-1", "document-1"), /expired/);
  seed(); invalidateAuthCeremonies();
  await assert.rejects(getGridPlusSetup("pairing-1", "document-1"), /expired/);
  seed(); clearInMemoryAuthCache();
  await assert.rejects(getGridPlusSetup("pairing-1", "document-1"), /expired/);
  seed(); closeDuringRead = true;
  await assert.rejects(getGridPlusSetup("pairing-1", "document-1"), /closed|expired/);
  closeDuringRead = false;
  assert.equal(gridPlusSetups.size, 0);
  seed(); disconnectGridPlusOnboardingDocument("document-1");
  await assert.rejects(getGridPlusSetup("pairing-1", "document-1"), /expired/);
});
