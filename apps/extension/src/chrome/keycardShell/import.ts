import { KEYCARD_SHELL_BUILD_ENABLED } from "../../app/buildFeatures";
import { handleUnlockWallet } from "../authHandlers";
import { resolvePasswordType } from "../sessionCache";
import { assertAccountStorageAuthorized } from "../accounts/authorization";
import { getAuthCeremonyEpoch } from "../authTransition";
import { ACCOUNTS_LOCK_KEY, getAccounts, saveAccounts } from "../accounts/repository";
import { setActiveAccountId } from "../accounts/selectionStorage";
import { WALLET_SECRET_OPERATION_LOCK_KEY, withStorageLock } from "../storageLock";
import { MAX_SHELL_ACCOUNTS_PER_IMPORT } from "./identity";
import { parseShellExport } from "./derive";
import type { KeycardShellAccount } from "../types";

export async function addShellAccounts(message: Record<string, unknown>) {
  if (!KEYCARD_SHELL_BUILD_ENABLED) throw new Error("Keycard Shell requires the Chromium extension.");
  if (await resolvePasswordType(handleUnlockWallet) !== "master") throw new Error("Adding accounts requires master access.");
  const epoch = getAuthCeremonyEpoch();
  const rows = message.addresses;
  if (typeof message.exportHex !== "string" || !Array.isArray(rows) || !rows.length || rows.length > MAX_SHELL_ACCOUNTS_PER_IMPORT) {
    throw new Error(`Select between 1 and ${MAX_SHELL_ACCOUNTS_PER_IMPORT} Keycard Shell accounts.`);
  }
  const { deviceId, derive } = parseShellExport(message.exportHex);
  const accounts = await withStorageLock(WALLET_SECRET_OPERATION_LOCK_KEY, () =>
    withStorageLock(ACCOUNTS_LOCK_KEY, async () => {
      assertAccountStorageAuthorized(epoch);
      const existing = await getAccounts();
      const seen = new Set(existing.filter(a => a.type !== "impersonator").map(a => a.address.toLowerCase()));
      const created = rows.map((row): KeycardShellAccount => {
        const derived = derive(row?.hdIndex);
        if (derived.address !== row.address || derived.hdPath !== row.hdPath || message.deviceId !== deviceId) {
          throw new Error("Account selection changed. Scan your Keycard Shell again.");
        }
        const address = derived.address.toLowerCase();
        if (seen.has(address)) throw new Error("This address is already in your wallet.");
        seen.add(address);
        return { ...derived, deviceId, type: "keycardShell", id: crypto.randomUUID(), createdAt: Date.now() };
      });
      assertAccountStorageAuthorized(epoch);
      await saveAccounts([...existing, ...created]);
      return created;
    }));
  await setActiveAccountId(accounts[0].id, epoch).catch(() => undefined);
  void chrome.runtime.sendMessage({ type: "accountsUpdated" }).catch(() => undefined);
  return { success: true, accounts, account: accounts[0] };
}
