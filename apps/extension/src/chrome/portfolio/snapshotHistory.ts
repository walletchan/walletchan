export interface HoldingsSnapshot {
  timestamp: number; // Unix ms
  totalValueUsd: number;
}

const MIN_INTERVAL_MS = 60 * 60 * 1000; // 1 hour
const DAY_MS = 86_400_000;
const DETAIL_MS = 8 * DAY_MS;
const HISTORY_MS = 400 * DAY_MS;

export function recentChartSnapshots<T extends HoldingsSnapshot>(history: readonly T[]) {
  const end = history.at(-1)?.timestamp ?? 0;
  return history.filter(point => point.timestamp >= end - DETAIL_MS);
}

/** Shared write policy for chronological account and bundle history. */
export function appendSnapshot(
  snapshots: readonly HoldingsSnapshot[],
  point: HoldingsSnapshot,
  force = false,
): HoldingsSnapshot[] | undefined {
  const now = point.timestamp;
  const last = snapshots.at(-1);
  if (!force && last && now - last.timestamp < MIN_INTERVAL_MS) return;

  // Preserve each UTC close and the first point after gaps so compaction
  // never erases a measured intraday change when there is no prior close.
  const pruned = snapshots.filter(({ timestamp }, index) => {
    if (timestamp >= now - DETAIL_MS) return true;
    if (timestamp < now - HISTORY_MS) return false;
    const day = Math.floor(timestamp / DAY_MS);
    const previous = snapshots[index - 1];
    const next = snapshots[index + 1];
    return !previous || Math.floor(previous.timestamp / DAY_MS) < day - 1 ||
      !next || Math.floor(next.timestamp / DAY_MS) !== day;
  });
  pruned.push(point);
  return pruned;
}
