import { getSeedGroups } from "../accountStorage";
import { assertCurrentMasterAuthorization } from "../masterAuthorization";
import { resolveMasterMnemonicAccess } from "../mnemonic/masterAccess";
import { saveSeedPhraseOnly } from "../mnemonic/savePhraseOnly";
import { WALLET_SECRET_OPERATION_LOCK_KEY, withStorageLock } from "../storageLock";
import { activeTank, nameKey, checkIndex, nextTankIndex, readRegistry, sameTank, tankKey, namedTanks, type TankEntry } from "./registry";
import { normalizeRefillAmount } from "@/constants/refillAmount";
import { editPermissions } from "./permissions";
import { verifyGroups } from "./seedIdentity";
import { checkNewIndex, recoverIndexes } from "./recovery";

function tankName(value: unknown) {
  if (typeof value !== "string" || !value.trim() || value.length > 48 || Array.from(value).some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127))
    throw Error("Invalid Gas Tank name");
  return value.trim();
}

export async function selectTankSeed(message: Record<string, unknown>) {
  const { action, seedGroupId: group } = message;
  if (action === "create") {
    const seed = await saveSeedPhraseOnly({ generate: true, mnemonic: "" }, true);
    return { success: true, id: seed.id, index: 0 };
  }
  const access = await resolveMasterMnemonicAccess();
  if (!access.success) throw Error("Master access required");
  const check = () => assertCurrentMasterAuthorization(access.authEpoch);
  // No network I/O under the wallet lock. Re-read the registry before merging discoveries.
  const candidate = action === "add" && typeof group === "string" ? await checkNewIndex(group, access) : undefined;
  const found = action === "discover" && typeof group === "string"
    ? await recoverIndexes(group, message.start, message.count, access) : [];
  return withStorageLock(WALLET_SECRET_OPERATION_LOCK_KEY, async () => {
    const groups = await getSeedGroups();
    const registry = await readRegistry();
    check();
    await verifyGroups(groups, registry, access);
    check();
    const entries = namedTanks(groups, registry);
    const active = activeTank(groups, registry);
    if (action === "permissions") return editPermissions(registry, entries, message, check);
    if (action === "list") return { success: true, active, grants: registry.grants ?? {},
      version: registry.permissionVersion ?? null, tanks: entries };

    function save(entry: TankEntry) {
      if (entry.name && registry.entries.some(old => old.name && !sameTank(old,entry) &&
          nameKey(old.name) === nameKey(entry.name!))) throw Error("Duplicate Gas Tank name");
      const existing = registry.entries.find(item => sameTank(item, entry));
      if (existing) Object.assign(existing, entry);
      else registry.entries.push(entry);
    }
    if (action === "refill") {
      const amount = typeof message.amount === "string" && normalizeRefillAmount(message.amount);
      if (!amount) throw Error("Invalid refill amount");
      if (!active || message.tankId !== tankKey(active)) throw Error("Gas Tank changed");
      save({ ...active, refillUsd: amount });
      await chrome.storage.local.set({ gasTanks: registry });
      return { success: true, amount };
    }
    if (typeof group !== "string" || !group || !entries.some(e => e.group === group)) throw Error("Seed changed");
    if (action === "discover") {
      for (const index of found) save({ group, index });
      if (found.length) {
        registry.entries = namedTanks(groups,registry);
        await chrome.storage.local.set({ gasTanks: registry });
      }
      return { success: true, found };
    }
    const index = action === "add"
      ? nextTankIndex(entries, group)
      : checkIndex(action === "select" && message.index === undefined ? 0 : message.index);
    if (action === "add" && registry.importedGroups?.includes(group)) {
      if (candidate?.index !== index) throw Error("Seed changed");
      if (candidate.used) {
        let name = "Recovered tank " + index;
        for (let n = 2; entries.some(e => nameKey(e.name) === nameKey(name)); n++) name = "Recovered tank " + index + " (" + n + ")";
        save({group,index,name});
        registry.entries = namedTanks(groups,registry);
        await chrome.storage.local.set({gasTanks:registry});
        return {success:false,error:`Recovered a previously used tank at index ${index}. Try again to create a separate tank.`};
      }
    }
    const ref = { group, index };
    const exists = entries.some(entry => sameTank(entry, ref));
    if (action === "add" || action === "restore") {
      if (!exists) save(message.name === undefined ? ref : { ...ref, name: tankName(message.name) });
      registry.active = ref;
    } else if (exists && action === "rename") {
      save({ ...ref, name: tankName(message.name) });
    } else if (exists && action === "select") {
      registry.active = ref;
    } else throw Error("Unknown Gas Tank");
    registry.entries = namedTanks(groups,registry);
    await chrome.storage.local.set({ gasTanks: registry });
    return { success: true, id: group, index };
  });
}
