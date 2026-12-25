import type { Account } from "@/chrome/types";
import { eligibleTankAccount } from "@/constants/gasTank";
import { sameTank, type TankRef, type TankRegistry } from "@/chrome/gasTank/registry";

export function uniqueSigners(accounts: Account[]) {
  const seen = new Set<string>();
  return accounts.filter(account => {
    const address = account.address.toLowerCase();
    if (!eligibleTankAccount(account) || seen.has(address)) return false;
    seen.add(address);
    return true;
  });
}

export function members(accounts: Account[], tank: TankRef, registry?: TankRegistry) {
  return uniqueSigners(accounts).filter(account => {
    const grant = registry?.grants?.[account.address.toLowerCase()];
    return grant && sameTank(grant, tank);
  });
}

export function membershipChanges(accounts: Account[], tank: TankRef, registry: TankRegistry, draft: string[]) {
  return uniqueSigners(accounts).flatMap(account => {
    const address = account.address.toLowerCase();
    const grant = registry.grants?.[address];
    const selected = draft.includes(address);
    if (selected === !!(grant && sameTank(grant, tank))) return [];
    return [{ accountId: account.id, address, tank: selected ? { group: tank.group, index: tank.index } : null }];
  });
}

export function fundingGroup(accounts: Account[], tank: TankRef, registry: TankRegistry) {
  const signers = uniqueSigners(accounts);
  const has = (address: string) => {
    const grant = registry.grants?.[address.toLowerCase()];
    return !!grant && sameTank(grant, tank);
  };
  return {
    tank, version: registry.permissionVersion ?? null, has,
    first: signers.find(account => has(account.address)),
    signer: (address: string) => signers.find(a => a.address.toLowerCase() === address.toLowerCase()),
  };
}

export type FundingGroup = ReturnType<typeof fundingGroup>;

export function fundingSections<T extends {address: string}, Marker>(accounts: readonly T[], group: FundingGroup, marker: Marker) {
  return [
    {label: "In this Gas Tank", marker, accounts: accounts.filter(a => group.has(a.address))},
    {label: "Other accounts", accounts: accounts.filter(a => !group.has(a.address))},
  ].filter(section => section.accounts.length);
}
