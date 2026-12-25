import { appendSnapshot, type HoldingsSnapshot } from "./snapshotHistory";

interface SnapshotStore {
  [address: string]: HoldingsSnapshot[];
}

const STORAGE_KEY = "portfolioSnapshotsV2";
const LEGACY_STORAGE_KEY = "portfolioSnapshots";

async function purgeLegacySnapshots(): Promise<void> {
  try {
    await chrome.storage.local.remove(LEGACY_STORAGE_KEY);
  } catch {
    // Chart history cleanup is best-effort and must not block live holdings.
  }
}

/**
 * Record a portfolio value snapshot for an address.
 * Skips if the last snapshot is less than 1 hour old.
 * Retains the final snapshot per older UTC day for the heatmap.
 */
export async function recordSnapshot(
  address: string,
  totalValueUsd: number,
  options: { force?: boolean } = {},
): Promise<boolean> {
  if (!Number.isFinite(totalValueUsd)) return false;
  // V1 totals may contain Tempo's eth_getBalance sentinel. They cannot be
  // repaired because snapshots do not retain a per-chain/token breakdown.
  await purgeLegacySnapshots();
  const key = address.toLowerCase();
  const data = await chrome.storage.local.get(STORAGE_KEY);
  const store: SnapshotStore = data[STORAGE_KEY] || {};
  const snapshots = store[key] || [];

  const history = appendSnapshot(snapshots, { timestamp: Date.now(), totalValueUsd }, options.force);
  if (!history) return false;
  store[key] = history;
  await chrome.storage.local.set({ [STORAGE_KEY]: store });
  return true;
}

/**
 * Get all snapshots for an address (for future chart consumption).
 */
export async function getSnapshots(
  address: string
): Promise<HoldingsSnapshot[]> {
  await purgeLegacySnapshots();
  const key = address.toLowerCase();
  const data = await chrome.storage.local.get(STORAGE_KEY);
  const store: SnapshotStore = data[STORAGE_KEY] || {};
  return store[key] || [];
}
