import { MAX_BATCH_CALLS } from "../provider/limits";
import { observations } from "../gasTank/refillJournal";
import { refillKey } from "../gasTank/refillKey";
import { withStorageLock } from "../storageLock";
import { clearHistoryDatabase, removeHistoryTransactions } from "./database";
import {
  getTxById, getTxHistory, notifyTxHistoryUpdated, TX_HISTORY_LOCK_KEY, updateTxInHistory,
} from "./repository";

// Roll back only a provisional row owned by a definitively rejected send.
// A submitted hash or a separately funded refill must survive for recovery.
export async function discardUnbroadcastTx(txId: string): Promise<boolean> {
  return withStorageLock(TX_HISTORY_LOCK_KEY, async () => {
    const row = await getTxById(txId);
    if (!row) return true;
    if (row.status !== "processing" || row.txHash || row.broadcastUncertain || row.gasTank) return false;
    await removeHistoryTransactions([txId]);
    notifyTxHistoryUpdated();
    return true;
  });
}

/** Fail abandoned processing entries without touching receipt-owned recovery. */
export async function cleanupStaleProcessingTxs(
  maxAgeMs: number = 5 * 60 * 1000,
): Promise<void> {
  const history = await getTxHistory();
  const now = Date.now();
  for (const tx of history) {
    if (tx.forceInclusionMeta) continue;
    if (tx.gasTank?.tank && tx.status === "processing") {
      const key = refillKey(tx.gasTank.tank);
      if ((await chrome.storage.session?.get(key))?.[key]?.pending?.id === tx.id || (await observations())[key]?.id === tx.id) continue;
    }
    if (tx.status === "processing" && now - tx.createdAt > maxAgeMs) {
      await updateTxInHistory(tx.id, {
        status: "failed",
        error: "Transaction timed out",
        completedAt: now,
      });
    }
  }
}

// A refill owns its Activity row and any still-needed approval receipts
// until the durable observation is removed, even after a browser restart.
async function protectedRows() {
  const ids = new Set<string>();
  for (const job of Object.values(await observations())) {
    ids.add(job.id);
    for (let i=0; i<(job.sequenceLength ?? 0)-1 && i<MAX_BATCH_CALLS; i++) ids.add(job.id+":leg:"+i);
  }
  return ids;
}

export async function clearTxHistory(): Promise<void> {
  await withStorageLock(TX_HISTORY_LOCK_KEY, async () => {
    const keep = await protectedRows();
    if (!keep.size) return clearHistoryDatabase();
    const ids = (await getTxHistory()).map(tx => tx.id).filter(id => !keep.has(id));
    if (ids.length) await removeHistoryTransactions(ids);
  });
  notifyTxHistoryUpdated();
}

export async function clearTxHistoryForAddresses(addresses: string[]): Promise<void> {
  if (addresses.length === 0) return;
  return withStorageLock(TX_HISTORY_LOCK_KEY, async () => {
    const keep = await protectedRows();
    const removeSet = new Set(addresses.map((address) => address.toLowerCase()));
    const history = await getTxHistory();
    const ids = history
      .filter((tx) => !keep.has(tx.id) && removeSet.has(tx.tx.from.toLowerCase()))
      .map((tx) => tx.id);
    if (ids.length === 0) return;
    await removeHistoryTransactions(ids);
    notifyTxHistoryUpdated();
  });
}
