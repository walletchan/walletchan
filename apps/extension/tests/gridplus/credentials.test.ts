import assert from "node:assert/strict";
import test from "node:test";
import { importVaultKey } from "../../src/chrome/crypto";
import { clearInMemoryAuthCache, setCachedVaultKey, setCachedPasswordType } from "../../src/chrome/sessionCache";
import { getAuthCeremonyEpoch, invalidateAuthCeremonies } from "../../src/chrome/authTransition";
import { assertGridPlusCredentialCurrent, prepareGridPlusPairing, readGridPlusCredential, validateGridPlusMasterRecovery, removeGridPlusPairingIfUnused } from "../../src/chrome/gridplus/repository";
import type { GridPlusCredential } from "../../src/chrome/gridplus/types";
import { gridPlusSetups, clearGridPlusTransientState } from "../../src/chrome/gridplus/transientState";

test("pairing credentials require master mutation and remain recoverable to agent/passkey sessions", async (t) => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "chrome");
  let stored: Record<string, any> = { accounts: [] };
  Object.defineProperty(globalThis, "chrome", { configurable: true, value: { storage: {
    local: { get: async (keys: string | string[]) => Object.fromEntries((Array.isArray(keys) ? keys : [keys]).map((key) => [key, stored[key]])),
      set: async (value: object) => { stored = { ...stored, ...structuredClone(value) }; } },
    sync: { get: async () => ({ autoLockTimeout: 0 }) },
  } } });
  t.after(() => { clearInMemoryAuthCache(); if (descriptor) Object.defineProperty(globalThis, "chrome", descriptor); else Reflect.deleteProperty(globalThis, "chrome"); });
  const key = await importVaultKey(new Uint8Array(32).fill(3));
  const credential: GridPlusCredential = { version: 1, purpose: "gridplus-pairing", pairingId: "pairing-1", deviceId: "SD0001", generation: "generation-1", privateKey: "01".repeat(32) };
  setCachedVaultKey(key); setCachedPasswordType("agent");
  await assert.rejects(prepareGridPlusPairing(credential, getAuthCeremonyEpoch()), /Authentication/);
  setCachedPasswordType("master");
  const epoch = getAuthCeremonyEpoch();
  const record = await prepareGridPlusPairing(credential, epoch);
  assert.equal(JSON.stringify(record).includes(credential.privateKey), false);
  stored.gridplusPairings = { version: 1, records: { "pairing-1": record } };
  setCachedPasswordType("agent");
  assert.deepEqual((await readGridPlusCredential("pairing-1", key)).credential, credential);
  await assertGridPlusCredentialCurrent("pairing-1", "generation-1", epoch);
  await assert.rejects(readGridPlusCredential("pairing-1", await importVaultKey(new Uint8Array(32).fill(4))), /decrypted/);
  stored.gridplusPairings.records["pairing-2"] = record;
  await assert.rejects(readGridPlusCredential("pairing-2", key), /verified/);
  delete stored.gridplusPairings.records["pairing-2"];
  await validateGridPlusMasterRecovery(key);
  stored.accounts = [{ type: "gridplus", deviceId: "missing" }];
  await assert.rejects(validateGridPlusMasterRecovery(key), /missing/);
  stored.accounts = [];
  stored.gridplusPairings.records["pairing-1"].generation = "generation-2";
  await assert.rejects(assertGridPlusCredentialCurrent("pairing-1", "generation-1", epoch), /changed/);
  invalidateAuthCeremonies();
  await assert.rejects(assertGridPlusCredentialCurrent("pairing-1", "generation-2", epoch), /Authentication/);
  clearInMemoryAuthCache();
  await assert.rejects(assertGridPlusCredentialCurrent("pairing-1", "generation-2", getAuthCeremonyEpoch()), /Authentication/);

  // One SafeCard removal must not delete a pairing still referenced by another account.
  stored.accounts = [{ type: "gridplus", deviceId: "pairing-1" }];
  await removeGridPlusPairingIfUnused("pairing-1");
  assert.ok(stored.gridplusPairings.records["pairing-1"]);
  stored.accounts = [];
  await removeGridPlusPairingIfUnused("pairing-1");
  assert.deepEqual(stored.gridplusPairings.records, {});
});

test("session teardown drops staged pairing state synchronously", () => {
  gridPlusSetups.set("test-setup", {} as never);
  clearGridPlusTransientState();
  assert.equal(gridPlusSetups.size, 0);
  gridPlusSetups.set("test-setup", {} as never);
  clearInMemoryAuthCache();
  assert.equal(gridPlusSetups.size, 0);
});
