import { getSeedGroups } from "../accountStorage";
import { assertCurrentMasterAuthorization } from "../masterAuthorization";
import { resolveMasterMnemonicAccess } from "../mnemonic/masterAccess";
import { saveSeedPhraseOnly } from "../mnemonic/savePhraseOnly";
import { WALLET_SECRET_OPERATION_LOCK_KEY, withStorageLock } from "../storageLock";

export async function selectedTankSeed(): Promise<string | undefined> {
  return (await chrome.storage.local.get("gasTankSeedId")).gasTankSeedId;
}

// Called only by an explicit Top up or Settings choice, never by a passive read.
export async function selectTankSeed(message: Record<string, unknown>) {
  if (message.action === "create") {
    // Check again inside the phrase writer's lock in case two popups raced.
    const group = await saveSeedPhraseOnly({ generate: true, mnemonic: "" }, true);
    return { success: true, id: group.id };
  }
  const id = message.seedGroupId;
  if (message.action !== "select" || typeof id !== "string" || !id) throw Error("Seed changed");
  const access = await resolveMasterMnemonicAccess();
  if (!access.success) throw Error("Master access required");
  return withStorageLock(WALLET_SECRET_OPERATION_LOCK_KEY, async () => {
    if (!(await getSeedGroups()).some(group => group.id === id)) throw Error("Seed changed");
    assertCurrentMasterAuthorization(access.authEpoch);
    await chrome.storage.local.set({ gasTankSeedId: id });
    return { success: true, id };
  });
}
