import { GridPlusDeviceError } from "./errors";
import { normalizeGridPlusRelay } from "../../lib/gridPlusRelay";
import { GRIDPLUS_RELAY_URL } from "../../constants/externalUrls";
import { getAddress } from "viem";
import { handleUnlockWallet } from "../authHandlers";
import { getAuthCeremonyEpoch } from "../authTransition";
import { assertCurrentMasterAuthorization } from "../masterAuthorization";
import { getCachedVaultKey, resolvePasswordType } from "../sessionCache";
import { WALLET_SECRET_OPERATION_LOCK_KEY, WALLET_SECRET_STORAGE_LOCK_KEY, withStorageLock } from "../storageLock";
import { getAccounts } from "../accounts/repository";
import { setActiveAccountId } from "../accounts/selectionStorage";
import { gridPlusSdk, type GridPlusClient } from "./sdk";
import { decodeGridPlusAccount, gridPlusDeviceId, gridPlusId, gridPlusWalletUid } from "./codecs";
import { gridPlusPath, gridPlusPathIndices, type GridPlusDerivationScheme } from "./derivation";
import { gridPlusOperations } from "./operation";
import { prepareGridPlusPairing, readGridPlusCredential, readGridPlusPairings } from "./repository";
import { GRIDPLUS_PAIRINGS_KEY, type GridPlusCredential } from "./types";

import { assertFreshGridPlusOnboarding, getGridPlusSetup as setupFor } from "./setupAuthorization";
import { gridPlusSetups as setups, type GridPlusSetup as Setup } from "./transientState";

async function masterEpoch(): Promise<string> {
  if (await resolvePasswordType(handleUnlockWallet) !== "master") {
    throw new Error("Pairing and importing accounts require master authorization.");
  }
  return getAuthCeremonyEpoch();
}

export function activeGridPlusWallet(client: GridPlusClient): string {
  return gridPlusWalletUid(client.getWalletUid());
}

function device(setup: Setup) {
  return { deviceId: setup.credential.pairingId, deviceLabel: "Gridplus", deviceModel: "Gridplus" };
}

export const beginGridPlusSetup = (input: Record<string, unknown>, owner: string) => beginSetup(input, owner, false);
export const beginGridPlusOnboardingSetup = (input: Record<string, unknown>, owner: string) => beginSetup(input, owner, true);
async function beginSetup(input: Record<string, unknown>, owner: string, onboarding: boolean) {
  if (onboarding) {
    await assertFreshGridPlusOnboarding(owner);
    if ([...setups.values()].some((setup) => setup.onboarding && setup.owner !== owner && setup.expiresAt > Date.now())) throw new Error("Another onboarding tab is pairing.");
  }
  const epoch = onboarding ? getAuthCeremonyEpoch() : await masterEpoch();
  for (const [id, item] of setups) {
    if (item.expiresAt <= Date.now() || item.epoch !== epoch) setups.delete(id);
  }
  if (setups.size >= 4) throw new Error("Close another Gridplus setup and try again.");
  const deviceId = gridPlusDeviceId(input.deviceId);
  const relayUrl = normalizeGridPlusRelay(input.relayUrl);
  let pairingId: string = crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const privateKey = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  bytes.fill(0);
  let credential: GridPlusCredential = { version: 1, purpose: "gridplus-pairing",
    pairingId, deviceId, generation: crypto.randomUUID(), privateKey, ...(relayUrl && relayUrl !== GRIDPLUS_RELAY_URL ? { relayUrl } : {}) };
  const records = await readGridPlusPairings();
  // Device IDs are scoped to the relay. Never reuse a pairing key on another host.
  for (const [existingId, record] of Object.entries(records)) {
    if (record.deviceId !== deviceId) continue;
    const key = getCachedVaultKey();
    if (!key) throw new Error("Wallet must be unlocked.");
    const existing = (await readGridPlusCredential(existingId, key)).credential;
    if (existing.relayUrl !== credential.relayUrl) continue;
    credential = existing;
    pairingId = existingId;
    break;
  }
  if (!onboarding) assertCurrentMasterAuthorization(epoch);
  return gridPlusOperations.run(gridPlusId(input.opId), async (check) => {
    const client = gridPlusSdk.create(credential.privateKey, credential.relayUrl);
    client.timeout = 20_000;
    const paired = await client.connect(deviceId);
    check();
    if (onboarding) await assertFreshGridPlusOnboarding(owner); else assertCurrentMasterAuthorization(epoch);
    if (getAuthCeremonyEpoch() !== epoch) throw new Error("Onboarding state changed.");
    check();
    client.timeout = 120_000;
    const setup: Setup = { client, credential, epoch, owner, expiresAt: Date.now() + 5 * 60_000, onboarding, ...(onboarding ? { onboardingOwner: owner } : {}) };
    if (paired === true) setup.walletUid = activeGridPlusWallet(client);
    setups.set(pairingId, setup);
    const expiresAt = setup.expiresAt;
    setTimeout(() => { if (setups.get(pairingId)?.expiresAt === expiresAt) setups.delete(pairingId); }, 5 * 60_000);
    return { ...device(setup), paired: paired === true };
  });
}

export async function pairGridPlusSetup(input: Record<string, unknown>, owner: string) {
  const setup = await setupFor(input.deviceId, owner);
  if (typeof input.code !== "string" || !/^[a-zA-Z0-9]{6,8}$/.test(input.code)) {
    throw new GridPlusDeviceError("pairingFailed");
  }
  return gridPlusOperations.run(gridPlusId(input.opId), async (check) => {
    await setup.client.pair(input.code as string);
    check(); await setupFor(input.deviceId, owner);
    setup.walletUid = activeGridPlusWallet(setup.client);
    return device(setup);
  });
}

export async function scanGridPlusSetup(input: Record<string, unknown>, owner: string) {
  const setup = await setupFor(input.deviceId, owner);
  if (!setup.walletUid) throw new Error("Pair your Gridplus first.");
  const start = input.startIndex as number;
  const count = input.count as number;
  if (!Number.isSafeInteger(count) || count < 1 || count > 20) throw new Error("Invalid address count.");
  const rows = Array.from({ length: count }, (_, index) => ({ hdIndex: start + index,
    hdPath: gridPlusPath(input.scheme as GridPlusDerivationScheme, start + index) }));
  return gridPlusOperations.run(gridPlusId(input.opId), async (check) => {
    await setup.client.fetchActiveWallet(); check(); await setupFor(input.deviceId, owner);
    if (activeGridPlusWallet(setup.client) !== setup.walletUid) throw new GridPlusDeviceError("wrongWallet");
    const addresses = [];
    for (const row of rows) {
      const values = await setup.client.getAddresses({ startPath: gridPlusPathIndices(row.hdPath), n: 1 });
      check(); await setupFor(input.deviceId, owner);
      if (values.length !== 1 || typeof values[0] !== "string") throw new Error("Gridplus returned invalid addresses.");
      addresses.push({ ...row, address: getAddress(values[0]) });
    }
    return addresses;
  });
}

export async function importGridPlusAccounts(input: Record<string, unknown>, owner: string) {
  const setup = await setupFor(input.deviceId, owner);
  if (setup.onboarding) throw new Error("Create the onboarding credential before importing accounts.");
  if (!setup.walletUid || !Array.isArray(input.addresses) || input.addresses.length < 1 || input.addresses.length > 20) {
    throw new Error("Select between 1 and 20 Gridplus accounts.");
  }
  const created = input.addresses.map((row) => decodeGridPlusAccount({ ...row,
    id: crypto.randomUUID(), type: "gridplus", deviceId: setup.credential.pairingId,
    walletUid: setup.walletUid, createdAt: Date.now() }));
  return gridPlusOperations.run(crypto.randomUUID(), async (check) => {
    await setup.client.fetchActiveWallet(); check(); await setupFor(input.deviceId, owner);
    if (activeGridPlusWallet(setup.client) !== setup.walletUid) throw new GridPlusDeviceError("wrongWallet");
    for (const account of created) {
      const addresses = await setup.client.getAddresses({ startPath: gridPlusPathIndices(account.hdPath), n: 1 });
      check(); await setupFor(input.deviceId, owner);
      if (typeof addresses[0] !== "string" || addresses[0].toLowerCase() !== account.address.toLowerCase()) {
        throw new Error("Gridplus address does not match the selected account.");
      }
    }
    const pairing = await prepareGridPlusPairing(setup.credential, setup.epoch);
    check();
    await withStorageLock(WALLET_SECRET_OPERATION_LOCK_KEY, () =>
      withStorageLock(WALLET_SECRET_STORAGE_LOCK_KEY, async () => {
        const accounts = await getAccounts();
        const seen = new Set(accounts.filter((account) => account.type !== "impersonator").map((account) => account.address.toLowerCase()));
        for (const account of created) {
          if (seen.has(account.address.toLowerCase())) throw new Error("This address is already in your wallet.");
          seen.add(account.address.toLowerCase());
        }
        const records = await readGridPlusPairings();
        records[setup.credential.pairingId] = { ...pairing, addedAt: records[setup.credential.pairingId]?.addedAt ?? pairing.addedAt };
        decodeGridPlusPairingLimit(records);
        check(); await setupFor(input.deviceId, owner);
        await chrome.storage.local.set({ accounts: [...accounts, ...created], [GRIDPLUS_PAIRINGS_KEY]: { version: 1, records } });
      }));
    setups.delete(setup.credential.pairingId);
    await setActiveAccountId(created[0].id, setup.epoch).catch(() => undefined);
    void chrome.runtime.sendMessage({ type: "accountsUpdated" }).catch(() => undefined);
    return created;
  });
}

function decodeGridPlusPairingLimit(records: object) {
  if (Object.keys(records).length > 100) throw new Error("Too many GridPlus pairings.");
}

export async function cancelGridPlusSetup(input: Record<string, unknown>, owner: string) {
  if (input.deviceId) {
    const setup = await setupFor(input.deviceId, owner);
    setups.delete(setup.credential.pairingId);
  }
  return { success: true, cancelled: typeof input.opId === "string" && gridPlusOperations.cancel(input.opId) };
}
