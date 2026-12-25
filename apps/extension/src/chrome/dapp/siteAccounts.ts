import { getAccounts } from "../accounts/repository";
import { getTabAccount } from "../accounts/selectionStorage";
import {
  getDappPermission,
  replaceDappAccounts,
  tabDappOrigin,
} from "../requests/dappPermissionStorage";
import { getSafeAccountRecord } from "../safe/accountRepository";
import { isSafeFeatureEnabled } from "../safe/featurePolicy";
import type { Account } from "../types";

export async function isProviderSupportedAccount(account: Account | null) {
  if (!account) return false;
  if (account.type !== "safe") return true;
  return isSafeFeatureEnabled("injectedDapp") && !!(await getSafeAccountRecord(account.id));
}

export async function resolveSiteAccounts(ids: string[] = [], tabId?: number) {
  if (!Array.isArray(ids) || !ids.length) return [];
  // A fresh tab snapshots the global choice. Existing tabs keep their own
  // selection. Only reorder IDs the origin already has permission to use.
  const wallet = ids.length > 1 && typeof tabId === "number" ? await getTabAccount(tabId) : null;
  const ordered = wallet ? primaryFirst(ids, wallet.id) : ids;
  const accounts = new Map((await getAccounts()).map((account) => [account.id, account]));
  const selected = ordered.map((id) => accounts.get(id)).filter((a): a is Account => !!a);
  const supported = await Promise.all(selected.map(isProviderSupportedAccount));
  return selected.filter((_, index) => supported[index]);
}

export async function siteRequestAccount(origin: string, from?: unknown, tabId?: number) {
  const grant = await getDappPermission(origin);
  const accounts = await resolveSiteAccounts(grant?.accountIds, from == null ? tabId : undefined);
  if (from === undefined || from === null) return accounts[0] ?? null;
  return (
    accounts.find((a) => typeof from === "string" && a.address.toLowerCase() === from.toLowerCase()) ??
    null
  );
}

export async function notifySiteAccounts(origin: string) {
  const tabs = await chrome.tabs.query({});
  await Promise.all(
    tabs.map(async (tab) => {
      if (tab.id != null && tabDappOrigin(tab.url) === origin) {
        await chrome.tabs.sendMessage(tab.id, { type: "dappAccountsChanged" }).catch(() => {});
      }
    }),
  );
  await chrome.runtime.sendMessage({ type: "dappPermissionsChanged", origin }).catch(() => {});
}

function primaryFirst(ids: string[], id: string) {
  return ids.includes(id) ? [id, ...ids.filter((other) => other !== id)] : ids;
}

export async function selectSiteAccount(tabId: number, accountId: string, previous?: string) {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  const origin = tabDappOrigin(tab?.url);
  if (!origin) return;
  const ids = (await getDappPermission(origin))?.accountIds;
  if (!ids || ids.length < 2) return;
  if (!ids.includes(accountId) || ids[0] === accountId) {
    // This tab may have been showing a different primary even though the
    // stored grant order hasn't changed. Refresh only the affected page.
    if (previous && previous !== ids[0] && ids.includes(previous)) {
      await chrome.tabs.sendMessage(tabId, { type: "dappAccountsChanged" }).catch(() => {});
    }
    return;
  }
  if (await replaceDappAccounts(origin, ids, primaryFirst(ids, accountId))) {
    await notifySiteAccounts(origin);
  }
}

export async function validateSiteSelection(tabId: number | undefined, ids: string[]) {
  const accounts = await resolveSiteAccounts(ids);
  if (
    !accounts.length ||
    accounts.length !== ids.length ||
    new Set(accounts.map((a) => a.address.toLowerCase())).size !== ids.length
  ) {
    throw new Error("Selected accounts are unavailable");
  }
  // Settings preserves the site’s order without consulting an unrelated tab.
  if (tabId === undefined) return ids;
  const wallet = await getTabAccount(tabId);
  return wallet ? primaryFirst(ids, wallet.id) : ids;
}
