import { readTabAccountsUnderLock, writeTabAccountsUnderLock, TAB_ACCOUNTS_LOCK_KEY } from "./tabSelectionRepository";
/** Synced global selection and device-local per-tab account selections. */

import type { Account } from "../types";
import { withStorageLock } from "../storageLock";
import {
  getAccountById,
  getAccounts,
} from "./repository";
import { assertAccountStorageAuthorized } from "./authorization";

const ACTIVE_ACCOUNT_ID_KEY = "activeAccountId";
const ACTIVE_ACCOUNT_LOCK_KEY = `sync:${ACTIVE_ACCOUNT_ID_KEY}`;

export async function getActiveAccountId(): Promise<string | null> {
  const result = await chrome.storage.sync.get(ACTIVE_ACCOUNT_ID_KEY);
  return result[ACTIVE_ACCOUNT_ID_KEY] || null;
}

export async function setActiveAccountId(
  accountId: string,
  expectedAuthEpoch?: string,
): Promise<void> {
  await withStorageLock(ACTIVE_ACCOUNT_LOCK_KEY, async () => {
    assertAccountStorageAuthorized(expectedAuthEpoch);
    await chrome.storage.sync.set({ [ACTIVE_ACCOUNT_ID_KEY]: accountId });
  });
}

export async function getActiveAccount(): Promise<Account | null> {
  const activeId = await getActiveAccountId();
  if (activeId) {
    const active = await getAccountById(activeId);
    if (active) return active;
  }

  // Repair stale/missing selection mirrors left by early multi-account builds.
  return withStorageLock(ACTIVE_ACCOUNT_LOCK_KEY, async () => {
    const [latestActiveId, accounts] = await Promise.all([
      chrome.storage.sync
        .get(ACTIVE_ACCOUNT_ID_KEY)
        .then((result) => result[ACTIVE_ACCOUNT_ID_KEY] || null),
      getAccounts(),
    ]);
    const latestActive = latestActiveId
      ? accounts.find((account) => account.id === latestActiveId) || null
      : null;
    if (latestActive) return latestActive;

    const fallback = accounts[0] || null;
    if (fallback) {
      await chrome.storage.sync.set({ [ACTIVE_ACCOUNT_ID_KEY]: fallback.id });
    } else if (latestActiveId) {
      await chrome.storage.sync.remove(ACTIVE_ACCOUNT_ID_KEY);
    }
    return fallback;
  });
}

export async function getTabAccounts(): Promise<Record<number, string>> {
  return withStorageLock(TAB_ACCOUNTS_LOCK_KEY, readTabAccountsUnderLock);
}

/**
 * Snapshot the global account on first use so later global changes do not
 * silently switch an established dapp tab.
 */
export async function getTabAccount(tabId: number): Promise<Account | null> {
  return withStorageLock(TAB_ACCOUNTS_LOCK_KEY, async () => {
    const tabAccounts = await readTabAccountsUnderLock();
    const accountId = tabAccounts[tabId];

    if (accountId) {
      const account = await getAccountById(accountId);
      if (account) return account;
      delete tabAccounts[tabId];
    }

    const fallback = await getActiveAccount();
    if (fallback) {
      tabAccounts[tabId] = fallback.id;
      await writeTabAccountsUnderLock(tabAccounts);
    } else if (accountId) {
      await writeTabAccountsUnderLock(tabAccounts);
    }
    return fallback;
  });
}

export async function setTabAccount(
  tabId: number,
  accountId: string,
): Promise<string | undefined> {
  const account = await getAccountById(accountId);
  if (!account) throw new Error("Account not found");

  return withStorageLock(TAB_ACCOUNTS_LOCK_KEY, async () => {
    const tabAccounts = await readTabAccountsUnderLock();
    const previous = tabAccounts[tabId];
    tabAccounts[tabId] = accountId;
    await writeTabAccountsUnderLock(tabAccounts);
    return previous;
  });
}

export async function clearTabAccount(tabId: number): Promise<void> {
  await withStorageLock(TAB_ACCOUNTS_LOCK_KEY, async () => {
    const tabAccounts = await readTabAccountsUnderLock();
    if (!(tabId in tabAccounts)) return;
    delete tabAccounts[tabId];
    await writeTabAccountsUnderLock(tabAccounts);
  });
}

export async function clearAllTabAccounts(): Promise<void> {
  await withStorageLock(TAB_ACCOUNTS_LOCK_KEY, async () => {
    await writeTabAccountsUnderLock({});
    await chrome.storage.sync.remove("tabAccounts").catch(() => {});
  });
}

export async function clearAccountSelection(): Promise<void> {
  await withStorageLock(TAB_ACCOUNTS_LOCK_KEY, async () => {
    await writeTabAccountsUnderLock({});
    await chrome.storage.sync.remove([ACTIVE_ACCOUNT_ID_KEY, "tabAccounts"]);
  });
}

export async function repairSelectionAfterRemoval(
  accountId: string,
  remainingAccounts: Account[],
): Promise<void> {
  const activeId = await getActiveAccountId();
  if (activeId === accountId) {
    if (remainingAccounts.length > 0) {
      await setActiveAccountId(remainingAccounts[0].id);
    } else {
      await chrome.storage.sync.remove(ACTIVE_ACCOUNT_ID_KEY);
    }
  }

  await withStorageLock(TAB_ACCOUNTS_LOCK_KEY, async () => {
    const tabAccounts = await readTabAccountsUnderLock();
    let changed = false;
    for (const tabId in tabAccounts) {
      if (tabAccounts[tabId] === accountId) {
        delete tabAccounts[tabId];
        changed = true;
      }
    }
    if (changed) {
      await writeTabAccountsUnderLock(tabAccounts);
    }
  });
}
