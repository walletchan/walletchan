import { assertCurrentMasterAuthorization } from "../masterAuthorization";
import type { MasterMnemonicAccess } from "../mnemonic/masterAccess";
import { getMnemonic } from "../mnemonic/operations";
import { deriveGasTankAddress } from "./identity";
import { abortQuotes } from "./permissions";
import { namedTanks, readRegistry, needsGroupCheck, sameTank, type TankRegistry } from "./registry";

// Called under the wallet operation lock. Ordinary account groups can represent
// disjoint imports of the same phrase. Only the first owns the tank namespace.
export async function verifyGroups(groups: {id:string}[], registry: TankRegistry, access: MasterMnemonicAccess) {
  if (!needsGroupCheck(groups, registry)) {
    const named = namedTanks(groups, registry);
    if (named.some(e => !registry.entries.some(old => sameTank(old,e) && old.name === e.name))) {
      registry.entries = named;
      assertCurrentMasterAuthorization(access.authEpoch);
      await chrome.storage.local.set({gasTanks:registry});
    }
    return;
  }
  const owners = new Map<string, string>();
  const aliases: Record<string,string> = {};
  for (const {id} of groups) {
    const phrase = await getMnemonic(id, {
      password: access.password, mnemonicKey: access.mnemonicKey, legacyVaultKey: access.vaultKey,
    });
    assertCurrentMasterAuthorization(access.authEpoch);
    if (!phrase) throw Error("Missing seed");
    const address = deriveGasTankAddress(phrase);
    const owner = owners.get(address);
    if (owner) aliases[id] = owner;
    else owners.set(address,id);
  }
  const entries = registry.entries.filter(e => !aliases[e.group]);
  for (const entry of registry.entries) {
    const group = aliases[entry.group];
    if (group && !entries.some(e => sameTank(e,{group,index:entry.index}))) entries.push({...entry,group});
  }
  registry.entries = entries;
  registry.aliases = aliases;
  if (registry.importedGroups) registry.importedGroups = registry.importedGroups.filter(id => !aliases[id]);
  registry.verifiedGroups = groups.map(g => g.id);
  registry.entries = namedTanks(groups, registry);
  if (registry.active && aliases[registry.active.group]) registry.active.group = aliases[registry.active.group];
  // Never silently combine permissions across what looked like separate tanks.
  const removed = revokeGroups(registry, new Set(Object.keys(aliases)));
  assertCurrentMasterAuthorization(access.authEpoch);
  await chrome.storage.local.set({gasTanks:registry});
  abortQuotes(removed);
}

// The seed writer already holds the operation lock. Finish identity checks
// before accountsUpdated so a request can use existing grants without Home.
export async function registerTankSeed(id: string, imported: boolean, access: MasterMnemonicAccess) {
  const {getSeedGroups} = await import("../accounts/seedGroupStorage");
  const registry = await readRegistry();
  const groups = await getSeedGroups();
  if (imported) registry.importedGroups = [...(registry.importedGroups ?? []),id];
  await verifyGroups(groups,registry,access);
}

function revokeGroups(registry: TankRegistry, groups: Set<string>) {
  const removed: string[] = [];
  for (const [address,grant] of Object.entries(registry.grants ?? {})) {
    if (!groups.has(grant.group)) continue;
    removed.push(grant.revision);
    delete registry.grants![address];
  }
  if (removed.length) registry.permissionVersion = crypto.randomUUID();
  return removed;
}

// Promote a remaining import of the same phrase without losing named indexes.
// Removing the owner always requires fresh permission from its members.
export function removeTankGroup(registry: TankRegistry, id: string) {
  const aliases = registry.aliases ?? {};
  const replacement = Object.keys(aliases).find(key => aliases[key] === id);
  delete aliases[id];
  if (replacement) {
    delete aliases[replacement];
    for (const key of Object.keys(aliases)) if (aliases[key] === id) aliases[key] = replacement;
    for (const entry of registry.entries) if (entry.group === id) entry.group = replacement;
    if (registry.active?.group === id) registry.active.group = replacement;
  } else {
    registry.entries = registry.entries.filter(e => e.group !== id);
    if (registry.active?.group === id) delete registry.active;
  }
  if (registry.verifiedGroups) registry.verifiedGroups = registry.verifiedGroups.filter(g => g !== id);
  if (registry.importedGroups) registry.importedGroups = registry.importedGroups.flatMap(group =>
    group !== id ? [group] : replacement ? [replacement] : []);
  return revokeGroups(registry, new Set([id]));
}
