import { gridPlusDeviceMessage } from "./errors";
import { getAccountById } from "../accounts/repository";
import { getCachedVaultKey, getPasswordType } from "../sessionCache";
import { assertCurrentMasterAuthorization } from "../masterAuthorization";
import { getAuthCeremonyEpoch } from "../authTransition";
import { gridPlusId } from "./codecs";
import { gridPlusPathIndices } from "./derivation";
import { gridPlusOperations } from "./operation";
import { readGridPlusCredential, assertGridPlusCredentialCurrent } from "./repository";
import { gridPlusSdk } from "./sdk";
import { gridPlusRecoveries, type GridPlusRecovery } from "./transientState";

const retry = { success: false, error: "Check your Lattice1 and reconnect to get a new code." };
const wrongWallet = { success: false, error: "Unlock the original wallet or SafeCard, then reconnect." };

function expireRecovery(owner: string, expiresAt: number) {
  setTimeout(() => {
    if (gridPlusRecoveries.get(owner)?.expiresAt === expiresAt) gridPlusRecoveries.delete(owner);
  }, 120_000);
}

/** Re-establish device trust for one saved account. No account import, writes or signing. */
export async function reconnectGridPlus(input: Record<string, unknown>, owner: string) {
  const id = "reconnect-" + gridPlusId(input.opId);
  const pending = gridPlusRecoveries.get(owner);
  if (input.step === "cancel") {
    if (pending?.id === id) {
      gridPlusRecoveries.delete(owner);
      gridPlusOperations.cancel(id);
    }
    return { cancelled: true };
  }
  const epoch = getAuthCeremonyEpoch();
  const key = getCachedVaultKey();
  if (!key || getPasswordType() !== "master") {
    return { success: false, error: "Unlock WalletChan with your master password to reconnect." };
  }
  const accountId = gridPlusId(input.accountId);
  const pairing = input.step === "pair";
  if (pairing && (!pending || pending.id !== id || pending.account.id !== accountId ||
      pending.epoch !== epoch || pending.expiresAt <= Date.now() ||
      typeof input.code !== "string" || !/^[a-zA-Z0-9]{6,8}$/.test(input.code))) return retry;
  if (!pairing && input.step !== "connect") return retry;
  if (!pairing && !pending && gridPlusRecoveries.size >= 4) return retry;
  return gridPlusOperations.run(id, async (check) => {
    let session: GridPlusRecovery;
    if (pairing) {
      session = pending!;
    } else {
      const account = await getAccountById(accountId);
      if (account?.type !== "gridplus") return retry;
      const { credential } = await readGridPlusCredential(account.deviceId, key);
      check();
      assertCurrentMasterAuthorization(epoch);
      const client = gridPlusSdk.create(credential.privateKey, credential.relayUrl);
      client.timeout = 20_000;
      session = { id, account, client, epoch, generation: credential.generation,
        deviceId: credential.deviceId, customRelay: !!credential.relayUrl, expiresAt: Date.now() + 120_000 };
      gridPlusRecoveries.set(owner, session);
      // Do not capture the client in the expiry timer after the session is consumed.
      expireRecovery(owner, session.expiresAt);
    }
    const { account, client } = session;
    const guard = async () => {
      const current = await getAccountById(accountId);
      await assertGridPlusCredentialCurrent(account.deviceId, session.generation, epoch);
      assertCurrentMasterAuthorization(epoch);
      check();
      if (gridPlusRecoveries.get(owner) !== session || session.expiresAt <= Date.now() ||
          current?.type !== "gridplus" || current.deviceId !== account.deviceId ||
          current.walletUid !== account.walletUid || current.hdPath !== account.hdPath ||
          current.address.toLowerCase() !== account.address.toLowerCase()) throw new Error("GridPlus account changed.");
    };
    let waiting = false;
    try {
      await guard();
      if (pairing) {
        await client.pair(input.code as string);
      } else if (await client.connect(session.deviceId) !== true) {
        await guard();
        waiting = true;
        return { needsCode: true, deviceId: session.deviceId, customRelay: session.customRelay };
      }
      await guard();
      await client.fetchActiveWallet();
      await guard();
      if (client.getWalletUid() !== account.walletUid) return wrongWallet;
      const addresses = await client.getAddresses({ startPath: gridPlusPathIndices(account.hdPath), n: 1 });
      await guard();
      if (client.getWalletUid() !== account.walletUid || addresses.length !== 1 ||
          addresses[0]?.toLowerCase() !== account.address.toLowerCase()) return wrongWallet;
      return { reconnected: true };
    } catch (error) {
      const message = gridPlusDeviceMessage(error);
      return message ? { success: false, error: message } : retry;
    } finally {
      if (!waiting && gridPlusRecoveries.get(owner) === session) gridPlusRecoveries.delete(owner);
    }
  });
}
