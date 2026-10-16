import { decryptWithVaultKey, encryptWithVaultKey } from "../crypto";
import { getCachedVaultKey, getPasswordType } from "../sessionCache";
import { assertCurrentMasterAuthorization } from "../masterAuthorization";
import { getAuthCeremonyEpoch, isCurrentAuthCeremonyEpoch } from "../authTransition";
import { WALLET_SECRET_STORAGE_LOCK_KEY, withStorageLock } from "../storageLock";
import { decodeGridPlusCredential, decodeGridPlusPairings } from "./codecs";
import { GRIDPLUS_PAIRINGS_KEY, type GridPlusCredential, type GridPlusPairingMap } from "./types";

export async function readGridPlusPairings(): Promise<GridPlusPairingMap> {
  const stored = await chrome.storage.local.get(GRIDPLUS_PAIRINGS_KEY);
  return decodeGridPlusPairings(stored[GRIDPLUS_PAIRINGS_KEY]);
}

/** Also used with an explicitly master-recovered key before factor removal. */
export async function readGridPlusCredential(pairingId: string, vaultKey: CryptoKey) {
  const record = (await readGridPlusPairings())[pairingId];
  if (!record) throw new Error("GridPlus pairing is missing. Pair your Lattice again.");
  const plaintext = await decryptWithVaultKey(vaultKey, record.encryptedCredential);
  if (!plaintext || plaintext.length > 2048) throw new Error("GridPlus pairing could not be decrypted.");
  const credential = decodeGridPlusCredential(JSON.parse(plaintext), { pairingId, deviceId: record.deviceId, generation: record.generation });
  return { credential, record };
}

export async function prepareGridPlusPairing(credential: GridPlusCredential, expectedEpoch: string) {
  assertCurrentMasterAuthorization(expectedEpoch);
  const key = getCachedVaultKey();
  if (!key) throw new Error("Unlock with the master password to pair your Lattice.");
  const encryptedCredential = await encryptWithVaultKey(key, JSON.stringify(credential));
  assertCurrentMasterAuthorization(expectedEpoch);
  return { deviceId: credential.deviceId, generation: credential.generation,
    label: "GridPlus Lattice1", addedAt: Date.now(), encryptedCredential };
}

/** No stale SDK callback can persist or revive a pairing after reset/removal. */
export async function assertGridPlusCredentialCurrent(pairingId: string, generation: string, epoch: string): Promise<void> {
  if (!isCurrentAuthCeremonyEpoch(epoch) || !getPasswordType() || !getCachedVaultKey()) {
    throw new Error("Authentication state changed. Unlock and try again.");
  }
  const record = (await readGridPlusPairings())[pairingId];
  if (!record || record.generation !== generation || !isCurrentAuthCeremonyEpoch(epoch) || !getPasswordType()) {
    throw new Error("GridPlus pairing changed. Review the request again.");
  }
}

export async function validateGridPlusMasterRecovery(key: CryptoKey): Promise<void> {
  const records = await readGridPlusPairings();
  const { accounts = [] } = await chrome.storage.local.get("accounts");
  if (!Array.isArray(accounts)) throw new Error("Invalid GridPlus account storage.");
  for (const account of accounts) {
    if (account.type === "gridplus" && !records[account.deviceId]) throw new Error("A GridPlus pairing is missing.");
  }
  for (const id of Object.keys(records)) await readGridPlusCredential(id, key);
}

export async function removeGridPlusPairingIfUnused(pairingId: string, expectedEpoch?: string): Promise<void> {
  await withStorageLock(WALLET_SECRET_STORAGE_LOCK_KEY, async () => {
    const { accounts } = await chrome.storage.local.get("accounts");
    if (!Array.isArray(accounts)) throw new Error("Invalid account storage.");
    if (accounts.some((account) => account.type === "gridplus" && account.deviceId === pairingId)) return;
    const records = await readGridPlusPairings();
    delete records[pairingId];
    if (expectedEpoch) assertCurrentMasterAuthorization(expectedEpoch);
    await chrome.storage.local.set({ [GRIDPLUS_PAIRINGS_KEY]: { version: 1, records } });
  });
}

export function gridPlusSigningEpoch(): string {
  if (!getPasswordType() || !getCachedVaultKey()) throw new Error("Wallet must be unlocked.");
  return getAuthCeremonyEpoch();
}
