import { KEYCARD_SHELL_BUILD_ENABLED } from "../../app/buildFeatures";
import type { Account } from "../types";
import { isSafeExecutorAccount } from "../safe/accountTypePolicy";

export const BUNKER_PAYER_TYPES = KEYCARD_SHELL_BUILD_ENABLED
  ? "private-key, seed-phrase, Ledger, Trezor or Keycard Shell"
  : "private-key, seed-phrase, Ledger or Trezor";
export const BUNKER_PAYER_ERROR = `Choose a ${BUNKER_PAYER_TYPES} gas payer`;

// Bunker needs signed bytes before journaling. GridPlus currently signs and broadcasts together.
export function isBunkerOuterPayer(account: Account) {
  return isSafeExecutorAccount(account) && account.type !== "gridplus" &&
    (account.type !== "keycardShell" || KEYCARD_SHELL_BUILD_ENABLED);
}

/** A saved payer is usable only while both its identity and signing capability survive. */
export function isBunkerPayerAvailable(payer: { id: string; address: string }, bunker: { accountId: string; address: string }, accounts: Account[]) {
  return payer.id === bunker.accountId && payer.address.toLowerCase() === bunker.address.toLowerCase() ||
    accounts.some(account => account.id === payer.id && account.address.toLowerCase() === payer.address.toLowerCase() && isBunkerOuterPayer(account));
}
