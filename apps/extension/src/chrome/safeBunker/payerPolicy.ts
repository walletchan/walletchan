import type { Account } from "../types";
import { isSafeExecutorAccount } from "../safe/accountTypePolicy";

// Bunker needs signed bytes before journaling. GridPlus currently signs and broadcasts together.
export function isBunkerOuterPayer(account: Account) {
  return isSafeExecutorAccount(account) && account.type !== "gridplus";
}

/** A saved payer is usable only while both its identity and signing capability survive. */
export function isBunkerPayerAvailable(payer: { id: string; address: string }, bunker: { accountId: string; address: string }, accounts: Account[]) {
  return payer.id === bunker.accountId && payer.address.toLowerCase() === bunker.address.toLowerCase() ||
    accounts.some(account => account.id === payer.id && account.address.toLowerCase() === payer.address.toLowerCase() && isBunkerOuterPayer(account));
}
