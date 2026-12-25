/** Durable ERC-5792 wallet_getCallsStatus repository. */

import { BUNDLE_STATUS, type BundleStatus } from "../erc5792Types";
import { withStorageLock } from "../storageLock";

const STORAGE_KEY = "bundleStatuses";
const MAX_ENTRIES = 100;
const RETENTION_MS = 24 * 60 * 60 * 1000;
const BUNDLE_STATUS_LOCK_KEY = `local:${STORAGE_KEY}`;

export async function getBundleStatuses(): Promise<BundleStatus[]> {
  const data = await chrome.storage.local.get(STORAGE_KEY);
  return data[STORAGE_KEY] || [];
}

export async function saveBundleStatus(status: BundleStatus): Promise<void> {
  return withStorageLock(BUNDLE_STATUS_LOCK_KEY, async () => {
    const statuses = await getBundleStatuses();
    statuses.push(status);
    while (statuses.length > MAX_ENTRIES) statuses.shift();
    await chrome.storage.local.set({ [STORAGE_KEY]: statuses });
  });
}

export async function getBundleStatus(
  bundleId: string,
): Promise<BundleStatus | null> {
  const statuses = await getBundleStatuses();
  return statuses.find((status) => status.id === bundleId) || null;
}

export async function updateBundleStatus(
  bundleId: string,
  updates: Partial<BundleStatus>,
  matches?: (bundle: BundleStatus) => boolean,
): Promise<void> {
  return withStorageLock(BUNDLE_STATUS_LOCK_KEY, async () => {
    const statuses = await getBundleStatuses();
    const index = statuses.findIndex((status) => status.id === bundleId);
    if (index === -1 || (matches && !matches(statuses[index]))) return;
    statuses[index] = { ...statuses[index], ...updates };
    await chrome.storage.local.set({ [STORAGE_KEY]: statuses });
  });
}

export async function removeBundleStatus(bundleId: string): Promise<void> {
  return withStorageLock(BUNDLE_STATUS_LOCK_KEY, async () => {
    const statuses = await getBundleStatuses();
    const filtered = statuses.filter((status) => status.id !== bundleId);
    if (filtered.length !== statuses.length) {
      await chrome.storage.local.set({ [STORAGE_KEY]: filtered });
    }
  });
}

export async function cleanupOldBundleStatuses(): Promise<void> {
  return withStorageLock(BUNDLE_STATUS_LOCK_KEY, async () => {
    const statuses = await getBundleStatuses();
    const now = Date.now();
    const valid = statuses.filter(
      (status) => now - status.createdAt < RETENTION_MS,
    );
    if (valid.length !== statuses.length) {
      await chrome.storage.local.set({ [STORAGE_KEY]: valid });
    }
  });
}

// Submitted bundles already persist their chain and hash. Cross-dapp sends can
// own several bundle IDs. Never touch split, separate-call or terminal records.
export async function settleSubmittedBundles(
  transactions: readonly Pick<import("../history/types").CompletedTransaction,
    "id" | "chainId" | "txHash" | "status" | "error" | "completedAt" | "gasTank">[],
  receipt?: import("../erc5792Types").BundleReceipt,
) {
  const terminal = new Map(transactions.filter(tx => tx.gasTank && tx.txHash &&
    (tx.status === "success" || tx.status === "failed" || tx.status === "dropped"))
    .map(tx => [tx.chainId + ":" + tx.txHash, tx]));
  if (!terminal.size) return;
  await withStorageLock(BUNDLE_STATUS_LOCK_KEY, async () => {
    const statuses = await getBundleStatuses();
    let changed = false;
    for (const bundle of statuses) {
      if (bundle.status !== BUNDLE_STATUS.PENDING || !bundle.txHash || bundle.splitMode || bundle.txHashes) continue;
      const tx = terminal.get(bundle.chainId + ":" + bundle.txHash);
      if (!tx || (bundle.id !== tx.id && !(bundle.atomic && tx.id.startsWith("cross-dapp-batch-")))) continue;
      bundle.status = tx.status === "success" ? BUNDLE_STATUS.CONFIRMED : BUNDLE_STATUS.REVERTED;
      bundle.completedAt = tx.completedAt ?? Date.now();
      if (tx.error) bundle.error = tx.error;
      if (receipt?.transactionHash === bundle.txHash) bundle.receipts = [receipt];
      changed = true;
    }
    if (changed) await chrome.storage.local.set({ [STORAGE_KEY]: statuses });
  });
}
