import assert from "node:assert/strict";
import test from "node:test";
import { importVaultKey } from "../../src/chrome/crypto";
import { clearInMemoryAuthCache, setCachedPasswordType, setCachedVaultKey } from "../../src/chrome/sessionCache";
import { invalidateAuthCeremonies } from "../../src/chrome/authTransition";
import { parseShellExport } from "../../src/chrome/keycardShell/derive";
import { addShellAccounts } from "../../src/chrome/keycardShell/import";
import { shellScanner } from "../../src/components/KeycardShell/frames";
import { fixtures } from "./exports";

test("master-only atomic import verifies every row and drops export material", async t => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "chrome");
  const stored: Record<string, unknown> = {};
  let writes = 0;
  let invalidate = false;
  Object.defineProperty(globalThis, "chrome", { configurable: true, value: {
    storage: {
      local: {
        get: async () => { if (invalidate) invalidateAuthCeremonies(); return stored; },
        set: async (patch: object) => { writes++; Object.assign(stored, structuredClone(patch)); },
      },
      sync: { set: async (patch: object) => Object.assign(stored, patch) },
    },
    runtime: { sendMessage: async (message: object) => assert.deepEqual(message, { type: "accountsUpdated" }) },
  } });
  t.after(() => {
    clearInMemoryAuthCache();
    if (descriptor) Object.defineProperty(globalThis, "chrome", descriptor);
    else Reflect.deleteProperty(globalThis, "chrome");
  });
  setCachedVaultKey(await importVaultKey(new Uint8Array(32).fill(3)));
  setCachedPasswordType("agent");
  const exportHex = shellScanner("crypto-hdkey")(fixtures[0].uri)!;
  const { derive, deviceId } = parseShellExport(exportHex);
  const first = derive(0);
  const second = derive(3);
  const selection = { deviceId, exportHex, addresses: [first, second] };
  await assert.rejects(addShellAccounts(selection), /master/);
  setCachedPasswordType("master");
  const rows = Array.from({ length: 21 }, (_, i) => derive(i));
  await assert.rejects(addShellAccounts({ ...selection, addresses: rows }), /between 1 and 20/);
  for (const patch of [
    { deviceId: "00000001" },
    { addresses: [first, first] },
    { addresses: [first, { ...second, hdIndex: 1 }] },
    { addresses: [first, { ...second, address: first.address }] },
    { addresses: [first, { ...second, hdPath: first.hdPath }] },
  ]) await assert.rejects(addShellAccounts({ ...selection, ...patch }));
  invalidate = true;
  await assert.rejects(addShellAccounts(selection), /Authentication/);
  invalidate = false;
  assert.equal(writes, 0);
  const result = await addShellAccounts(selection);
  assert.equal(stored.activeAccountId, result.accounts[0].id);
  assert.equal(writes, 1);
  assert.deepEqual(stored.accounts, [first, second].map((row, i) => ({
    ...row, id: result.accounts[i].id, createdAt: result.accounts[i].createdAt, type: "keycardShell", deviceId,
  })));
  await assert.rejects(addShellAccounts(selection), /already/);
  assert.equal(writes, 1);
  const next = Array.from({ length: 20 }, (_, i) => derive(i + 4));
  const imported = await addShellAccounts({ ...selection, addresses: next });
  assert.deepEqual(imported.accounts.map(row => row.address), next.map(row => row.address));
  assert.equal(writes, 2);
});
