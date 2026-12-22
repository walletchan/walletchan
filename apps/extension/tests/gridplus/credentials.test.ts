import { normalizeGridPlusRelay } from "../../src/lib/gridPlusRelay";
import { decodeGridPlusCredential } from "../../src/chrome/gridplus/codecs";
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
  const custom = { ...credential, relayUrl: "http://192.168.1.9:8080" };
  const encrypted = await prepareGridPlusPairing(custom, epoch);
  assert.equal(JSON.stringify(encrypted).includes(custom.relayUrl), false);
  stored.gridplusPairings = { version: 1, records: { "pairing-1": encrypted } };
  assert.deepEqual((await readGridPlusCredential("pairing-1", key)).credential, custom);
  for (const relayUrl of ["", null, "http://example.org", custom.relayUrl + "/"]) {
    assert.throws(() => decodeGridPlusCredential({ ...credential, relayUrl }, credential));
  }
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

test("GridPlus accepts local HTTP and remote HTTPS relays, and only blank input uses the default", () => {
  for (const empty of [undefined, "", "  "]) assert.equal(normalizeGridPlusRelay(empty), undefined);
  for (const url of ["http://localhost:8080", "http://127.0.0.1:9003", "http://[::1]", "http://192.168.2.5", "http://device.local", "https://relay.example/path"]) {
    assert.equal(normalizeGridPlusRelay(" " + url + "/ "), url);
  }
  for (const bad of [false, null, {}, "not a URL", "ftp://localhost", "http://localhost.example",
    "http://8.8.8.8", "https://user:pass@relay.example", "http://localhost?token", "https://relay.example/#",
    "https://relay.example/" + "a".repeat(512)]) {
    assert.throws(() => normalizeGridPlusRelay(bad));
  }
});
