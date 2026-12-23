import { getAuthCeremonyEpoch } from "../../authTransition";
import { assertCurrentMasterAuthorization } from "../../masterAuthorization";
import { getPasswordType, isWalletUnlocked } from "../../sessionCache";
import { WALLET_SECRET_OPERATION_LOCK_KEY, withStorageLock } from "../../storageLock";
import { hasShieldFunds } from "../commitments/portfolio";
import { readPrivacyVault } from "../repository";
import { PRIVACY_RECOVERY_BACKUP_STORAGE_KEY, readPrivacyRecoveryBackup } from "./backup";

/** Home receives one boolean. Never initialize a vault or start network sync here. */
export async function needsShieldBackup(hasFunds = hasShieldFunds): Promise<boolean> {
  if (!isWalletUnlocked() || getPasswordType() !== "master") return false;
  const vault = await readPrivacyVault();
  if (vault.status !== "valid" || !vault.record.recovery) return false;
  const marker = await readPrivacyRecoveryBackup(vault.record.keyId);
  if (marker?.version === 3 && marker.confirmed) return false;
  return hasFunds();
}

export async function confirmShieldBackup(revealId: string): Promise<void> {
  const epoch = getAuthCeremonyEpoch();
  await withStorageLock(WALLET_SECRET_OPERATION_LOCK_KEY, async () => {
    const vault = await readPrivacyVault();
    if (vault.status !== "valid" || !vault.record.recovery) throw new Error("Missing phrase");
    const marker = await readPrivacyRecoveryBackup(vault.record.keyId, vault.record.revision);
    if (marker?.version !== 3 || marker.revealId !== revealId) throw new Error("Stale reveal");
    assertCurrentMasterAuthorization(epoch);
    if (!marker.confirmed) {
      await chrome.storage.local.set({
        [PRIVACY_RECOVERY_BACKUP_STORAGE_KEY]: { ...marker, confirmed: true },
      });
    }
  });
}
