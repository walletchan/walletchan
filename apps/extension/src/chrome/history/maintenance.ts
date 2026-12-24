import { withStorageLock } from "../storageLock";
import {
  clearHistoryDatabase,
  removeHistoryTransactions,
} from "./database";
import {
  getTxById,
  getTxHistory,
  notifyTxHistoryUpdated,
  TX_HISTORY_LOCK_KEY,
  updateTxInHistory,
} from "./repository";

/** A declined wallet prompt never produced a transaction. Keep any broadcast record. */
export async function discardRejectedWalletTransaction(id: string): Promise<void> {
  await withStorageLock(TX_HISTORY_LOCK_KEY, async () => {
    const tx = await getTxById(id);
    if (tx?.accountType !== "walletConnect" || tx.txHash ||
        (tx.status !== "processing" && !(tx.status === "failed" && tx.broadcastUncertain))) return;
    await removeHistoryTransactions([id]);
    notifyTxHistoryUpdated();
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
    if (tx.status === "processing" && now - tx.createdAt > maxAgeMs) {
      await updateTxInHistory(tx.id, {
        status: "failed",
        ...(tx.accountType === "walletConnect"
          ? { broadcastUncertain: true, error: "Wallet response interrupted. Check your wallet before retrying." }
          : { error: "Transaction timed out" }),
        completedAt: now,
      });
    }
  }
}

export async function clearTxHistory(): Promise<void> {
  await withStorageLock(TX_HISTORY_LOCK_KEY, clearHistoryDatabase);
  notifyTxHistoryUpdated();
}

export async function clearTxHistoryForAddresses(addresses: string[]): Promise<void> {
  if (addresses.length === 0) return;
  return withStorageLock(TX_HISTORY_LOCK_KEY, async () => {
    const removeSet = new Set(addresses.map((address) => address.toLowerCase()));
    const history = await getTxHistory();
    const ids = history
      .filter((tx) => removeSet.has(tx.tx.from.toLowerCase()))
      .map((tx) => tx.id);
    if (ids.length === 0) return;
    await removeHistoryTransactions(ids);
    notifyTxHistoryUpdated();
  });
}
