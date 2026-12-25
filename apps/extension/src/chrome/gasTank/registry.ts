export type TankRef = { group: string; index: number };
export type TankEntry = TankRef & { name?: string; refillUsd?: string };
export type TankGrant = TankRef & { revision: string };
export type TankRegistry = {
  // Only group IDs are persisted. The derived comparison addresses stay in memory.
  verifiedGroups?: string[];
  importedGroups?: string[];
  aliases?: Record<string, string>;
  active?: TankRef;
  entries: TankEntry[];
  grants?: Record<string, TankGrant>;
  permissionVersion?: string;
};

export const LAST_TANK_INDEX = 0x7fffffff;

export function checkIndex(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > LAST_TANK_INDEX)
    throw Error("Invalid Gas Tank index");
  return value;
}

// Normally append. A restored final index must not prevent further creation.
export function nextTankIndex(entries: TankRef[], group: string) {
  const indexes = entries.filter(e => e.group === group).map(e => e.index);
  const highest = indexes.reduce((max, index) => Math.max(max, index), 0);
  if (highest < LAST_TANK_INDEX) return highest + 1;
  const used = new Set(indexes);
  let next = 1;
  while (used.has(next)) next++;
  return checkIndex(next);
}

export function tankKey({ group, index }: TankRef) {
  return JSON.stringify([group, checkIndex(index)]);
}

export function sameTank(a: TankRef, b: TankRef) {
  return a.group === b.group && a.index === b.index;
}

export async function readRegistry(): Promise<TankRegistry> {
  return (await chrome.storage.local.get("gasTanks")).gasTanks ?? { entries: [] };
}

export function needsGroupCheck(groups: readonly {id:string}[], registry: TankRegistry) {
  return groups.length > 1 && groups.some(g => !registry.verifiedGroups?.includes(g.id));
}

export function tankGroups<T extends {id:string}>(groups: readonly T[], registry: TankRegistry) {
  return groups.filter(g => !registry.aliases?.[g.id]);
}

// Index zero is available without writing to storage on wallet open.
export function tanksFor(groups: readonly { id: string }[], registry: TankRegistry) {
  return tankGroups(groups, registry).flatMap(({ id }) => {
    const entries = registry.entries.filter(entry => entry.group === id);
    if (!entries.some(entry => entry.index === 0)) entries.unshift({ group: id, index: 0 });
    return entries.sort((a, b) => a.index - b.index);
  });
}

export function activeTank(groups: readonly { id: string }[], registry: TankRegistry) {
  groups = tankGroups(groups, registry);
  const { active } = registry;
  if (active && groups.some(g => g.id === active.group) &&
      (active.index === 0 || registry.entries.some(entry => sameTank(entry, active)))) return active;
  return groups.length ? { group: groups[0].id, index: 0 } : undefined;
}

export function nameKey(name: string) {
  return name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

export function namedTanks(groups: readonly { id: string }[], registry: TankRegistry) {
  const entries = tanksFor(groups, registry);
  const reserved = new Set(entries.map(e => e.name && nameKey(e.name)));
  const used = new Set<string>();
  let number = 1;
  return entries.map(entry => {
    let name = entry.name;
    if (!name || used.has(nameKey(name))) {
      do { name = "Gas Tank " + number++; } while (reserved.has(nameKey(name)));
    }
    used.add(nameKey(name));
    return { ...entry, name };
  });
}

export type NamedTank = ReturnType<typeof namedTanks>[number];
