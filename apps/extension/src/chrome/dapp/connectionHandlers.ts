import { clearTabAccount, getActiveAccount, getTabAccount } from "../accountStorage";
import {
  normalizeDappOrigin,
  replaceDappAccounts,
  getDappPermission, getDappPermissions,
  getPendingDappConnectionRequests,
  grantDappPermission,
  tabDappOrigin,
  senderDappOrigin,
  removePendingDappConnectionRequests,
  revokeDappPermission,
  savePendingDappConnectionRequest,
  touchDappPermission,
  type PendingDappConnectionRequest,
} from "../requests/dappPermissionStorage";
import { openExtensionPopup, writeResultToStorage } from "../txHandlers";
import { matchesViewerDocument } from "./onchainOrigin";
import { tabHasDappAccountScope } from "./accountScope";
import { cancelPendingRequestsForDappOrigin } from "../requests/pendingDappRequestLifecycle";
import { beginDappOriginRevocation, finishDappOriginRevocation } from "../requests/pendingRequestLifecycle";
import { clearProviderRequestSurfaceHint } from "../windowing/providerRequestSurface";
import { withDappAccountBinding } from "./accountRemovalPrivacy";
import { isProviderSupportedAccount, resolveSiteAccounts, validateSiteSelection, notifySiteAccounts } from "./siteAccounts";

function safeTitle(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const title = value.trim().slice(0, 120);
  return title || undefined;
}

function safeFavicon(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 16_384) return null;
  if (/^https?:\/\//i.test(value)) return value;
  if (/^data:image\/(?:png|gif|webp|jpeg);base64,/i.test(value)) return value;
  return null;
}

async function accountForTab(tabId?: number) {
  return typeof tabId === "number"
    ? await getTabAccount(tabId)
    : await getActiveAccount();
}
async function writeConnectionResult(
  request: PendingDappConnectionRequest,
  result: {
    success: boolean;
    accounts?: string[];
    error?: string;
    code?: number;
  },
) {
  await writeResultToStorage(`dappConnectionResult:${request.id}`, result);
}

function broadcastPermissionsChanged(origin?: string) {
  chrome.runtime
    .sendMessage({ type: "dappPermissionsChanged", origin })
    .catch(() => {});
}

export async function handleGetDappAccounts(
  _message: { chainId?: unknown },
  sender: chrome.runtime.MessageSender,
) {
  if (sender.frameId !== undefined && sender.frameId !== 0) {
    return { success: true, accounts: [] as string[] };
  }
  const origin = senderDappOrigin(sender);
  const permission = origin && await getDappPermission(origin);
  const accounts = await resolveSiteAccounts(permission ? permission.accountIds : [], sender.tab?.id);
  return {
    success: true,
    accounts: accounts.map(account => account.address),
    accountTypes: accounts.map(account => account.type),
  };
}

export async function handleRequestDappConnection(
  message: {
    requestId?: unknown;
    title?: unknown;
    favicon?: unknown;
    chainId?: unknown;
  },
  sender: chrome.runtime.MessageSender,
) {
  const requestId =
    typeof message.requestId === "string" ? message.requestId : "";
  const origin = senderDappOrigin(sender);
  clearProviderRequestSurfaceHint(sender.tab?.windowId);

  if (!requestId || !origin) return;
  if (sender.frameId !== undefined && sender.frameId !== 0) {
    await writeResultToStorage(`dappConnectionResult:${requestId}`, {
      success: false,
      error: "Connect WalletChan from the top-level site",
      code: 4100,
    });
    return;
  }

  const title = safeTitle(message.title);
  const favicon = safeFavicon(message.favicon);
  const permission = await getDappPermission(origin);
  if (permission?.accountIds?.length) {
    await touchDappPermission(origin, { title, favicon });
    await writeResultToStorage(`dappConnectionResult:${requestId}`, {
      success: true,
      accounts: (await resolveSiteAccounts(permission.accountIds, sender.tab?.id)).map(a => a.address),
    });
    broadcastPermissionsChanged(origin);
    return;
  }

  const account = await accountForTab(sender.tab?.id);
  if (!account) {
    await writeResultToStorage(`dappConnectionResult:${requestId}`, {
      success: false,
      error: "No active account",
      code: 4100,
    });
    return;
  }
  const requestChainId = Number(message.chainId);
  if (!(await isProviderSupportedAccount(account))) {
    await writeResultToStorage(`dappConnectionResult:${requestId}`, {
      success: false,
      error: "Safe account is unavailable for connection",
      code: 4200,
    });
    return;
  }

  const existing = (await getPendingDappConnectionRequests()).find(
    (request) => request.origin === origin && request.tabId === sender.tab?.id,
  );
  if (existing) {
    await writeResultToStorage(`dappConnectionResult:${requestId}`, {
      success: false,
      error: "A connection request is already pending for this site",
      code: -32002,
    });
    return;
  }

  const request: PendingDappConnectionRequest = {
    id: requestId,
    origin,
    hostname: new URL(origin).hostname,
    title,
    favicon,
    tabId: sender.tab?.id,
    frameId: sender.frameId,
    chainId: Number.isSafeInteger(requestChainId) && requestChainId > 0 ? requestChainId : undefined,
    timestamp: Date.now(),
  };
  await savePendingDappConnectionRequest(request);
  chrome.runtime
    .sendMessage({ type: "newPendingDappConnectionRequest", request })
    .catch(() => {});
  await openExtensionPopup(sender.tab?.windowId);
}

async function confirmDappConnectionUnderBindingLock(requestId: string, accountIds?: string[]) {
  const pending = (await getPendingDappConnectionRequests()).find(
    (request) => request.id === requestId,
  );
  if (!pending) {
    return { success: false, error: "Connection request not found" };
  }
  const requestTab =
    typeof pending.tabId === "number"
      ? await chrome.tabs.get(pending.tabId).catch(() => null)
      : null;
  if (
    !requestTab ||
    tabDappOrigin(requestTab.url) !== pending.origin ||
    !(await matchesViewerDocument(pending.origin, pending.tabId!, pending.id)) ||
    (pending.frameId !== undefined && pending.frameId !== 0)
  ) {
    await removePendingDappConnectionRequests(
      (request) => request.id === pending.id,
    );
    await writeConnectionResult(pending, {
      success: false,
      error: "Connection request is no longer active",
      code: 4100,
    });
    return { success: false, error: "Connection request is no longer active" };
  }

  const fallback = accountIds === undefined ? await accountForTab(pending.tabId) : null;
  const ids = accountIds ?? (fallback ? [fallback.id] : []);
  let selected: string[];
  try {
    selected = await validateSiteSelection(pending.tabId!, ids);
  } catch {
    return { success: false, error: "Selected accounts unavailable" };
  }
  const accounts = (await resolveSiteAccounts(selected)).map(a => a.address);
  await grantDappPermission(pending, selected);
  const matching = await removePendingDappConnectionRequests(
    (request) => request.origin === pending.origin,
  );
  await Promise.all(
    matching.map(async (request) => {
      await writeConnectionResult(request, {
        success: true,
        accounts,
      });
    }),
  );
  broadcastPermissionsChanged(pending.origin);
  return { success: true };
}

export async function handleConfirmDappConnection(requestId: string, accountIds?: string[]) {
  return withDappAccountBinding(() =>
    confirmDappConnectionUnderBindingLock(requestId, accountIds),
  );
}

export async function handleRejectDappConnection(requestId: string) {
  const removed = await removePendingDappConnectionRequests(
    (request) => request.id === requestId,
  );
  if (removed.length === 0) {
    return { success: false, error: "Connection request not found" };
  }
  await Promise.all(
    removed.map((request) =>
      writeConnectionResult(request, {
        success: false,
        error: "User rejected the connection request",
        code: 4001,
      }),
    ),
  );
  await Promise.all(
    removed.map(async (request) => {
      if (
        typeof request.tabId === "number" &&
        !(await tabHasDappAccountScope(request.tabId))
      ) {
        await clearTabAccount(request.tabId);
      }
    }),
  );
  return { success: true };
}

export async function handleRevokeDappPermission(origin: string) {
  const normalizedOrigin = beginDappOriginRevocation(origin);
  let revoked = false;
  try {
    revoked = normalizedOrigin
      ? await revokeDappPermission(normalizedOrigin)
      : false;
    if (normalizedOrigin) {
      // Deleting visibility alone is insufficient: confirmations already open
      // in another surface must not remain signable under the old grant.
      await cancelPendingRequestsForDappOrigin(normalizedOrigin);
    }
  } finally {
    if (normalizedOrigin) finishDappOriginRevocation(normalizedOrigin);
  }
  if (revoked) {
    const tabs = await chrome.tabs.query({});
    await Promise.all(
      tabs.map(async (tab) => {
        if (!tab.id || tabDappOrigin(tab.url) !== normalizedOrigin) {
          return;
        }
        await clearTabAccount(tab.id);
        await chrome.tabs
          .sendMessage(tab.id, { type: "dappPermissionRevoked" })
          .catch(() => {});
      }),
    );
    broadcastPermissionsChanged(normalizedOrigin || undefined);
  }
  return { success: true, revoked };
}

export async function handleGetDappConnectionContext(tabId: number) {
  if (!Number.isInteger(tabId) || tabId < 0) {
    return { success: false, error: "A valid tab id is required" };
  }
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  const origin = tabDappOrigin(tab?.url);
  if (!tab || !origin) {
    return {
      success: true,
      context: {
        tabId,
        origin: null,
        hostname: "No active site",
        title: undefined,
        favicon: null,
        connected: false,
      },
    };
  }
  const permission = await getDappPermission(origin);
  return {
    success: true,
    context: {
      tabId,
      origin,
      hostname: new URL(origin).hostname,
      title: permission?.title || safeTitle(tab.title),
      favicon: permission?.favicon || safeFavicon(tab.favIconUrl),
      connected: !!permission?.accountIds?.length,
      accountIds: permission?.accountIds,
    },
  };
}

export { getDappPermissions, getPendingDappConnectionRequests };

export async function handleUpdateDappAccounts(message: {
  origin: string; accountIds: string[]; previous: string[];
} & ({ source: "settings"; approvedAt: number; tabId?: never } | { source?: never; tabId: number })) {
  return withDappAccountBinding(async () => {
    const { origin, tabId, accountIds, previous } = message;
    if (!origin || normalizeDappOrigin(origin) !== origin || !Array.isArray(previous) ||
        !previous.length || !Array.isArray(accountIds)) {
      throw new Error("Invalid site selection");
    }
    const approvedAt = message.source === "settings" ? message.approvedAt : undefined;
    if (message.source === "settings") {
      if (tabId !== undefined || !Number.isFinite(approvedAt)) throw new Error("Invalid site grant");
      const grant = await getDappPermission(origin);
      if (grant?.origin !== origin || grant.approvedAt !== approvedAt ||
          JSON.stringify(grant.accountIds) !== JSON.stringify(previous)) {
        throw new Error("Site permissions changed");
      }
    } else {
      if (!Number.isInteger(tabId) || tabId === undefined || tabId < 0 ||
          tabDappOrigin((await chrome.tabs.get(tabId)).url) !== origin) {
        throw new Error("The active site has changed");
      }
    }
    const next = await validateSiteSelection(tabId, accountIds);
    if (JSON.stringify(previous) === JSON.stringify(next)) return { success: true };
    const removing = previous.some(id => !next.includes(id));
    if (removing) beginDappOriginRevocation(origin);
    try {
      if (!await replaceDappAccounts(origin, previous, next, approvedAt)) {
        throw new Error("Site permissions changed");
      }
      if (removing) await cancelPendingRequestsForDappOrigin(origin, next);
    } finally {
      if (removing) finishDappOriginRevocation(origin);
    }
    await notifySiteAccounts(origin);
    return { success: true };
  });
}
