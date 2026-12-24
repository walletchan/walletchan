import { onchainOrigin, viewerName, viewerSenderName } from "../dapp/onchainOrigin";
import { withStorageLock } from "../storageLock";

export interface DappPermission {
  origin: string;
  hostname: string;
  title?: string;
  favicon?: string | null;
  /** Ordered, with the last explicitly selected site account first. */
  accountIds?: string[];
  approvedAt: number;
  lastConnectedAt: number;
}

export interface PendingDappConnectionRequest {
  id: string;
  origin: string;
  hostname: string;
  title?: string;
  favicon?: string | null;
  tabId?: number;
  frameId?: number;
  chainId?: number;
  timestamp: number;
}

const PERMISSIONS_KEY = "dappPermissions";
const PENDING_KEY = "pendingDappConnectionRequests";
const PERMISSIONS_LOCK = `local:${PERMISSIONS_KEY}`;
const PENDING_LOCK = `local:${PENDING_KEY}`;
const MAX_PENDING_CONNECTION_REQUESTS = 20;
// One exact origin cannot monopolize the global prompt queue by issuing many
// concurrent eth_requestAccounts calls. EIP-1193 callers should await the
// outstanding request before trying again.
const MAX_PENDING_CONNECTION_REQUESTS_PER_ORIGIN = 1;

async function updatePendingRequestBadge(): Promise<void> {
  const { updateBadge } = await import("./pendingTxStorage");
  await updateBadge();
}

export function tabDappOrigin(url?: string): string | null {
  const name = viewerName(url);
  return name ? onchainOrigin(name) : webOrigin(url);
}

export function senderDappOrigin(sender: chrome.runtime.MessageSender): string | null {
  const name = viewerSenderName(sender);
  return name ? onchainOrigin(name) : webOrigin(sender.origin || sender.url);
}

export function normalizeDappOrigin(value: string | undefined): string | null {
  if (value?.startsWith("onchain://")) return onchainOrigin(value.slice("onchain://".length));
  return webOrigin(value);
}

function webOrigin(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.origin.toLowerCase();
  } catch {
    return null;
  }
}

export async function getDappPermissions(): Promise<Record<string, DappPermission>> {
  const stored = await chrome.storage.local.get(PERMISSIONS_KEY);
  return (stored[PERMISSIONS_KEY] as Record<string, DappPermission> | undefined) || {};
}

export async function getDappPermission(
  origin: string,
): Promise<DappPermission | null> {
  const normalized = normalizeDappOrigin(origin);
  if (!normalized) return null;
  return (await getDappPermissions())[normalized] || null;
}

export async function grantDappPermission(
  request: PendingDappConnectionRequest,
  accountIds: string[],
): Promise<DappPermission> {
  return withStorageLock(PERMISSIONS_LOCK, async () => {
    const permissions = await getDappPermissions();
    const now = Date.now();
    const previous = permissions[request.origin];
    const permission: DappPermission = {
      origin: request.origin,
      hostname: request.hostname,
      title: request.title || previous?.title,
      favicon: request.favicon || previous?.favicon || null,
      accountIds,
      approvedAt: previous?.approvedAt || now,
      lastConnectedAt: now,
    };
    permissions[request.origin] = permission;
    await chrome.storage.local.set({ [PERMISSIONS_KEY]: permissions });
    return permission;
  });
}

export async function touchDappPermission(
  origin: string,
  metadata: Pick<PendingDappConnectionRequest, "title" | "favicon"> = {},
): Promise<void> {
  await withStorageLock(PERMISSIONS_LOCK, async () => {
    const permissions = await getDappPermissions();
    const permission = permissions[origin];
    if (!permission) return;
    permissions[origin] = {
      ...permission,
      title: metadata.title || permission.title,
      favicon: metadata.favicon || permission.favicon || null,
      lastConnectedAt: Date.now(),
    };
    await chrome.storage.local.set({ [PERMISSIONS_KEY]: permissions });
  });
}

export async function revokeDappPermission(origin: string): Promise<boolean> {
  const normalized = normalizeDappOrigin(origin);
  if (!normalized) return false;
  return withStorageLock(PERMISSIONS_LOCK, async () => {
    const permissions = await getDappPermissions();
    if (!permissions[normalized]) return false;
    delete permissions[normalized];
    await chrome.storage.local.set({ [PERMISSIONS_KEY]: permissions });
    return true;
  });
}

export async function getPendingDappConnectionRequests(): Promise<
  PendingDappConnectionRequest[]
> {
  const stored = await chrome.storage.local.get(PENDING_KEY);
  return (stored[PENDING_KEY] as PendingDappConnectionRequest[] | undefined) || [];
}

export async function savePendingDappConnectionRequest(
  request: PendingDappConnectionRequest,
): Promise<void> {
  await withStorageLock(PENDING_LOCK, async () => {
    const requests = await getPendingDappConnectionRequests();
    if (requests.some((pending) => pending.id === request.id)) {
      throw new Error("Connection request already exists");
    }
    if (requests.length >= MAX_PENDING_CONNECTION_REQUESTS) {
      throw new Error("Too many pending connection requests");
    }
    if (
      requests.filter((pending) => pending.origin === request.origin).length >=
      MAX_PENDING_CONNECTION_REQUESTS_PER_ORIGIN
    ) {
      throw new Error("This site already has a pending connection request");
    }
    requests.push(request);
    await chrome.storage.local.set({ [PENDING_KEY]: requests });
  });
  await updatePendingRequestBadge();
}

export async function removePendingDappConnectionRequests(
  predicate: (request: PendingDappConnectionRequest) => boolean,
): Promise<PendingDappConnectionRequest[]> {
  const removed = await withStorageLock(PENDING_LOCK, async () => {
    const requests = await getPendingDappConnectionRequests();
    const removed = requests.filter(predicate);
    if (removed.length > 0) {
      await chrome.storage.local.set({
        [PENDING_KEY]: requests.filter((request) => !predicate(request)),
      });
    }
    return removed;
  });
  if (removed.length > 0) await updatePendingRequestBadge();
  return removed;
}

/** Compare inside the permission lock so stale editors cannot restore a revoked grant. */
export async function replaceDappAccounts(origin: string, previous: string[], next: string[], approvedAt?: number) {
  return withStorageLock(PERMISSIONS_LOCK, async () => {
    const permissions = await getDappPermissions();
    const current = permissions[origin];
    if (!current || (approvedAt !== undefined && current.approvedAt !== approvedAt) ||
        JSON.stringify(current.accountIds) !== JSON.stringify(previous)) return false;
    permissions[origin] = { ...current, accountIds: next };
    await chrome.storage.local.set({ [PERMISSIONS_KEY]: permissions });
    return true;
  });
}

export async function migrateDappPermissions() {
  const { getTabAccounts } = await import("../accounts/selectionStorage");
  const mappings = await getTabAccounts();
  const tabs = await chrome.tabs.query({});
  await withStorageLock(PERMISSIONS_LOCK, async () => {
    const permissions = await getDappPermissions();
    let changed = false;
    for (const [origin, permission] of Object.entries(permissions)) {
      if (permission.accountIds !== undefined) continue;
      // An origin-only grant has no record of the last account after its tab closes.
      const matches = tabs.filter(tab => tab.id != null && mappings[tab.id] && tabDappOrigin(tab.url) === origin);
      const tab = matches.find(tab => tab.active) ?? matches[0];
      if (tab?.id != null) permission.accountIds = [mappings[tab.id]];
      else delete permissions[origin];
      changed = true;
    }
    if (changed) await chrome.storage.local.set({ [PERMISSIONS_KEY]: permissions });
  });
}
