import { getAccountById, getAccounts, getSeedGroups, normalizeEvmAccountAddress } from "../accountStorage";
import { eligibleTankAccount } from "@/constants/gasTank";
import type { Account } from "../types";
import { needsGroupCheck, readRegistry, sameTank, tanksFor, type TankGrant, type TankRef, type TankRegistry } from "./registry";

function accountAddress(account: Account | null | undefined) {
  if (!eligibleTankAccount(account)) throw Error("No eligible account");
  return normalizeEvmAccountAddress(account.address);
}

// Treat a multi-account Save as a single edit. A stale drawer cannot silently
// move a member assigned by another wallet window since the drawer opened.
export async function editPermissions(registry: TankRegistry, tanks: TankRef[],
  message: Record<string, unknown>, check: () => void) {
  const { changes, version } = message;
  if (version !== (registry.permissionVersion ?? null)) throw Error("Gas Tank permissions changed");
  if (!Array.isArray(changes) || !changes.length) throw Error("Invalid permission");
  const accounts = await getAccounts();
  const grants = { ...registry.grants };
  const seen = new Set<string>();
  const removed: string[] = [];
  for (const change of changes) {
    const address = normalizeEvmAccountAddress(change.address);
    if (seen.has(address)) throw Error("Invalid permission");
    seen.add(address);
    const old = grants[address];
    if (change.tank === null) {
      if (!old) throw Error("Invalid permission");
      delete grants[address];
    } else {
      if (accountAddress(accounts.find(a => a.id === change.accountId)) !== address) throw Error("Sender changed");
      const target = tanks.find(t => sameTank(t, change.tank));
      if (!target) throw Error("Unknown Gas Tank");
      if (old && sameTank(old, target)) continue;
      grants[address] = { group: target.group, index: target.index, revision: crypto.randomUUID() };
    }
    if (old) removed.push(old.revision);
  }
  const permissionVersion = crypto.randomUUID();
  check();
  await chrome.storage.local.set({ gasTanks: { ...registry, grants, permissionVersion } });
  abortQuotes(removed);
  return { success: true, version: permissionVersion };
}

export function abortQuotes(removed: string[]) {
  for (const revision of removed) {
    for (const controller of fetching.get(revision) ?? []) controller.abort();
  }
}

export async function refillPermission(accountId: string, sender?: string) {
  const [account, groups, registry] = await Promise.all([getAccountById(accountId), getSeedGroups(), readRegistry()]);
  const address = accountAddress(account);
  if (sender !== undefined && normalizeEvmAccountAddress(sender) !== address) throw Error("Sender changed");
  const grant = registry.grants?.[address];
  if (needsGroupCheck(groups, registry) || !grant?.revision || !tanksFor(groups, registry).some(t => sameTank(t, grant)))
    throw Error("Gas Tank permission required");
  const name = registry.entries.length > 1 && registry.entries.find(t => sameTank(t,grant))?.name;
  return { ...(name && {tankName:name}), address, group: grant.group, index: grant.index, revision: grant.revision };
}

export type RefillPermission = TankGrant & { address: string; tankName?: string };

export async function checkPermission(accountId: string, expected: RefillPermission) {
  const current = await refillPermission(accountId, expected.address);
  if (current.revision !== expected.revision || !sameTank(current, expected))
    throw Error("Gas Tank permissions changed");
}

const fetching = new Map<string, Set<AbortController>>();

// The worker owns these requests. Cancel all parallel quotes for a removed grant.
export async function withQuoteSignal<T>(revision: string, run: (signal: AbortSignal) => Promise<T>) {
  const requests = fetching.get(revision) ?? new Set<AbortController>();
  const controller = new AbortController();
  requests.add(controller);
  fetching.set(revision, requests);
  try {
    return await run(controller.signal);
  } finally {
    requests.delete(controller);
    if (!requests.size) fetching.delete(revision);
  }
}
