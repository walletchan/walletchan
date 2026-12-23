export const PRIVACY_RECOVERY_BACKUP_STORAGE_KEY = "privacyRecoveryBackup";

export interface PrivacyRecoveryBackupRecordV1 {
  version: 1;
  keyId: string;
  verifiedAt: number;
}

export interface PrivacyRecoveryBackupRecordV2 {
  version: 2;
  keyId: string;
  revision: number;
  verifiedAt: number;
}

export interface PrivacyRecoveryBackupRecordV3 extends Omit<PrivacyRecoveryBackupRecordV2, "version"> {
  version: 3;
  revealId: string;
  confirmed: boolean;
}

export type PrivacyRecoveryBackupRecord =
  | PrivacyRecoveryBackupRecordV1
  | PrivacyRecoveryBackupRecordV2
  | PrivacyRecoveryBackupRecordV3;

function valid(value: unknown): value is PrivacyRecoveryBackupRecord {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  const baseValid =
    typeof record.keyId === "string" &&
    record.keyId.length > 0 && record.keyId.length <= 128 &&
    typeof record.verifiedAt === "number" &&
    Number.isSafeInteger(record.verifiedAt) && record.verifiedAt > 0;
  if (!baseValid) return false;
  if (record.version === 1) return Object.keys(value).length === 3;
  if (typeof record.revision !== "number" ||
      !Number.isSafeInteger(record.revision) || record.revision < 0) return false;
  if (record.version === 2) return Object.keys(value).length === 4;
  return record.version === 3 && Object.keys(value).length === 6 &&
    typeof record.revealId === "string" && /^[0-9a-f-]{36}$/.test(record.revealId) &&
    typeof record.confirmed === "boolean";
}

export async function readPrivacyRecoveryBackup(
  expectedKeyId?: string,
  expectedRevision?: number,
): Promise<PrivacyRecoveryBackupRecord | null> {
  const stored = await chrome.storage.local.get(PRIVACY_RECOVERY_BACKUP_STORAGE_KEY);
  const record = stored[PRIVACY_RECOVERY_BACKUP_STORAGE_KEY];
  if (
    !valid(record) ||
    (expectedKeyId && record.keyId !== expectedKeyId) ||
    (expectedRevision !== undefined &&
      (record.version === 1 || record.revision !== expectedRevision))
  ) return null;
  return record;
}

/** Called under the wallet-secret lock. Only restore or explicit confirmation clears Home. */
export async function markPrivacyRecoveryBackedUp(
  keyId: string,
  revision: number,
  action: "reveal" | "restore",
): Promise<string | null> {
  const current = await readPrivacyRecoveryBackup(keyId);
  const confirmed = action === "restore" || (current?.version === 3 && current.confirmed);
  if (current?.version === 3 && current.revision === revision && current.confirmed === confirmed) {
    return confirmed ? null : current.revealId;
  }
  const record: PrivacyRecoveryBackupRecordV3 = {
    version: 3,
    keyId,
    revision,
    verifiedAt: Date.now(),
    revealId: crypto.randomUUID(),
    confirmed,
  };
  await chrome.storage.local.set({ [PRIVACY_RECOVERY_BACKUP_STORAGE_KEY]: record });
  return confirmed ? null : record.revealId;
}
