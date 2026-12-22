import { GridPlusDeviceError } from "./errors";
import { GRIDPLUS_DISCONNECTED } from "../../lib/gridPlusRecovery";
import { captureGridPlus7702Guard, isGridPlus7702Disabled, GRIDPLUS_7702_DISABLED_ERROR } from "./executionPolicy";
import { GRIDPLUS_BUILD_ENABLED } from "../../app/buildFeatures";
import { handleUnlockWallet } from "../authHandlers";
import { getAccountById } from "../accountStorage";
import { getCachedVaultKey, resolvePasswordType } from "../sessionCache";
import { decodeGridPlusAccount, gridPlusWalletUid } from "./codecs";
import { gridPlusOperations } from "./operation";
import { readGridPlusPairings, assertGridPlusCredentialCurrent, gridPlusSigningEpoch, readGridPlusCredential } from "./repository";
import { gridPlusSdk, type GridPlusClient } from "./sdk";
import type { GridPlusAccount } from "./types";

export async function ensureGridPlusSigningSession(password = "") {
  if (!GRIDPLUS_BUILD_ENABLED) throw new Error("GridPlus is not enabled in this build.");
  const restored = await resolvePasswordType(handleUnlockWallet);
  if (!restored && password) {
    const result = await handleUnlockWallet(password);
    if (!result.success) throw new Error("Wallet must be unlocked.");
  }
  gridPlusSigningEpoch();
}

/** Pin the pairing across both approvals and the final parent broadcast. */
export async function captureGridPlusPairingGuard(pairingId: string) {
  const epoch = gridPlusSigningEpoch();
  const record = (await readGridPlusPairings())[pairingId];
  if (!record) throw new Error(GRIDPLUS_DISCONNECTED);
  return () => assertGridPlusCredentialCurrent(pairingId, record.generation, epoch);
}

export async function withGridPlusClient<T>(input: { opId: string; account: GridPlusAccount; releasesTransaction?: boolean; requires7702?: boolean; expectedEpoch?: string },
  work: (client: GridPlusClient, guard: () => Promise<void>, beginEffect: () => void) => Promise<T>): Promise<T> {
  if (!GRIDPLUS_BUILD_ENABLED) throw new Error("GridPlus is not enabled in this build.");
  decodeGridPlusAccount(input.account);
  const policyGuard = input.requires7702 ? captureGridPlus7702Guard(input.account.id) : () => {};
  const epoch = gridPlusSigningEpoch();
  if (input.expectedEpoch !== undefined && input.expectedEpoch !== epoch) throw new Error("Signing session changed. Review the request again.");
  const key = getCachedVaultKey();
  if (!key) throw new Error("Wallet must be unlocked.");
  return gridPlusOperations.run(input.opId, async (check) => {
    const { credential } = await readGridPlusCredential(input.account.deviceId, key);
    const guard = async () => {
      check();
      policyGuard();
      const current = await getAccountById(input.account.id);
      if (!current || current.type !== "gridplus" || current.deviceId !== input.account.deviceId ||
          current.walletUid !== input.account.walletUid || current.hdPath !== input.account.hdPath ||
          current.address.toLowerCase() !== input.account.address.toLowerCase()) {
        throw new Error("The Gridplus account changed. Review the request again.");
      }
      if (input.requires7702 && isGridPlus7702Disabled(current)) throw new Error(GRIDPLUS_7702_DISABLED_ERROR);
      await assertGridPlusCredentialCurrent(input.account.deviceId, credential.generation, epoch);
      check();
      policyGuard();
    };
    await guard();
    const client = gridPlusSdk.create(credential.privateKey, credential.relayUrl);
    client.timeout = 20_000;
    if (await client.connect(credential.deviceId) !== true) throw new Error(GRIDPLUS_DISCONNECTED);
    await guard();
    if (gridPlusWalletUid(client.getWalletUid()) !== input.account.walletUid) {
      throw new GridPlusDeviceError("wrongWallet");
    }
    client.timeout = 120_000;
    const version = client.getFwVersion();
    if (!version || ![version.major, version.minor, version.fix].every(n => Number.isSafeInteger(n) && n >= 0) ||
        (version.major === 0 && version.minor < 15)) throw new Error("Update Gridplus firmware to version 0.15.0 or later.");
    const result = await work(client, guard, () => { policyGuard(); check.beginEffect(); });
    if (!input.releasesTransaction) await guard();
    return result;
  });
}

export const cancelGridPlusOperation = async (opId: string) => gridPlusOperations.cancel(opId);
