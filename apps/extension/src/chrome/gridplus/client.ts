import { GRIDPLUS_BUILD_ENABLED } from "../../app/buildFeatures";
import { handleUnlockWallet } from "../authHandlers";
import { getAccountById } from "../accountStorage";
import { getCachedVaultKey, resolvePasswordType } from "../sessionCache";
import { decodeGridPlusAccount, gridPlusWalletUid } from "./codecs";
import { gridPlusOperations } from "./operation";
import { assertGridPlusCredentialCurrent, gridPlusSigningEpoch, readGridPlusCredential } from "./repository";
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

export async function withGridPlusClient<T>(input: { opId: string; account: GridPlusAccount; releasesTransaction?: boolean },
  work: (client: GridPlusClient, guard: () => Promise<void>, beginEffect: () => void) => Promise<T>): Promise<T> {
  if (!GRIDPLUS_BUILD_ENABLED) throw new Error("GridPlus is not enabled in this build.");
  decodeGridPlusAccount(input.account);
  const epoch = gridPlusSigningEpoch();
  const key = getCachedVaultKey();
  if (!key) throw new Error("Wallet must be unlocked.");
  return gridPlusOperations.run(input.opId, async (check) => {
    const { credential } = await readGridPlusCredential(input.account.deviceId, key);
    const guard = async () => {
      check();
      const current = await getAccountById(input.account.id);
      if (!current || current.type !== "gridplus" || current.deviceId !== input.account.deviceId ||
          current.walletUid !== input.account.walletUid || current.hdPath !== input.account.hdPath ||
          current.address.toLowerCase() !== input.account.address.toLowerCase()) {
        throw new Error("The Lattice account changed. Review the request again.");
      }
      await assertGridPlusCredentialCurrent(input.account.deviceId, credential.generation, epoch);
      check();
    };
    await guard();
    const client = gridPlusSdk.create(credential.privateKey);
    client.timeout = 20_000;
    if (await client.connect(credential.deviceId) !== true) throw new Error("Lattice pairing was revoked. Add your Lattice again.");
    await guard();
    if (gridPlusWalletUid(client.getWalletUid()) !== input.account.walletUid) {
      throw new Error("Unlock the expected wallet or SafeCard on your Lattice.");
    }
    client.timeout = 120_000;
    const version = client.getFwVersion();
    if (version.major === 0 && version.minor < 15) throw new Error("Update Lattice firmware to version 0.15.0 or later.");
    const result = await work(client, guard, check.beginEffect);
    if (!input.releasesTransaction) await guard();
    return result;
  });
}

export const cancelGridPlusOperation = async (opId: string) => gridPlusOperations.cancel(opId);
