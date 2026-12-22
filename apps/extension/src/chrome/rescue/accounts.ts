import { getAddress, isAddress } from "viem";
import { getAccounts, saveAccounts, ACCOUNTS_LOCK_KEY } from "../accounts/repository";
import { withStorageLock, WALLET_SECRET_OPERATION_LOCK_KEY } from "../storageLock";
import { assertCurrentMasterAuthorization } from "../masterAuthorization";
import type { Account, BaseAccount } from "../types";
import { assertRescueWindowClosed, local, RescueError } from "./policy";

export async function changeRescueAccount(id: string, epoch: string, update: (a: Account) => void) {
  return withStorageLock(ACCOUNTS_LOCK_KEY, async () => {
    const accounts = await getAccounts();
    const account = accounts.find((a) => a.id === id);
    if (!account || !local(account)) throw new RescueError("Select a local account.");
    update(account);
    assertCurrentMasterAuthorization(epoch);
    await saveAccounts(accounts);
    chrome.runtime.sendMessage({ type: "accountsUpdated" }).catch(() => {});
  });
}

type Window = NonNullable<BaseAccount["rescueWindows"]>[number];

// Called under the operation lock. Only undo our own unsubmitted reservation,
// never a replacement, an account reset, or another network's submission.
export function reserveSubmission(account: Account, chainId: number, window: Window,
  payerId?: string, recipient?: string) {
  if (!account.compromised) throw new RescueError("Account status changed.");
  const previous = account.rescueWindows?.[chainId];
  const { id, address, rescuePayerId, rescuePayers, rescueLastRecipient } = account;
  account.rescueWindows = { ...account.rescueWindows, [chainId]: window };
  if (recipient) account.rescueLastRecipient = recipient;
  if (payerId) {
    account.rescuePayerId = payerId;
    delete account.rescuePayers;
  }

  // Cleanup is allowed after a relock. No signing or new preference is authorized.
  return () => withStorageLock(ACCOUNTS_LOCK_KEY, async () => {
    const accounts = await getAccounts();
    const current = accounts.find((a) => a.id === id && a.address === address && a.compromised);
    const windows = current?.rescueWindows;
    const held = windows?.[chainId];
    if (!current || !windows || !held || held.payer !== window.payer ||
        held.expires !== window.expires || held.requestId !== window.requestId) return;
    if (previous) windows[chainId] = previous;
    else delete windows[chainId];
    if (!Object.keys(windows).length) delete current.rescueWindows;
    if (payerId && current.rescuePayerId === payerId) {
      current.rescuePayerId = rescuePayerId;
      current.rescuePayers = rescuePayers;
    }
    if (recipient && current.rescueLastRecipient === recipient)
      current.rescueLastRecipient = rescueLastRecipient;
    await saveAccounts(accounts);
    chrome.runtime.sendMessage({ type: "accountsUpdated" }).catch(() => {});
  });
}

export function setCompromised(id: string, enabled: boolean, epoch: string, recipient?: unknown) {
  return withStorageLock(WALLET_SECRET_OPERATION_LOCK_KEY, () =>
    changeRescueAccount(id, epoch, (account) => {
      if (enabled === true) {
        if (recipient !== undefined) {
          if (typeof recipient !== "string" || !isAddress(recipient) || BigInt(recipient) <= 0xffffn ||
            recipient.toLowerCase() === account.address.toLowerCase()) {
            throw new RescueError("Choose a different recipient address.");
          }
          account.rescueLastRecipient = getAddress(recipient);
        }
        account.compromised = true;
      } else if (enabled === false) {
        delete account.rescueLastRecipient;
        assertRescueWindowClosed(account);
        delete account.compromised;
        delete account.rescuePayerId;
        delete account.rescuePayers;
        delete account.rescueWindows;
      } else throw new RescueError("Invalid account setting.");
    }),
  );
}
