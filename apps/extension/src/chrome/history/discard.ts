import { withStorageLock } from "../storageLock";
import { removeHistoryTransactions } from "./database";
import { getTxById, notifyTxHistoryUpdated, TX_HISTORY_LOCK_KEY } from "./repository";

// Roll back only a provisional row owned by a definitively rejected send.
// A submitted hash or a separately funded refill must survive for recovery.
export async function discardUnbroadcastTx(txId: string, preparedRefill?: { tank: string; started: number }): Promise<boolean> {
  return withStorageLock(TX_HISTORY_LOCK_KEY, async () => {
    const row = await getTxById(txId);
    if (!row) return true;
    if (row.status !== "processing" || row.txHash || row.broadcastUncertain) return false;
    if (preparedRefill) {
      const meta = row.gasTank;
      if (row.createdAt !== preparedRefill.started || meta?.tank !== preparedRefill.tank ||
          meta.stage !== "refilling" || meta.sourceTxHash || meta.destinationTxHash || meta.broadcastAt) return false;
    } else if (row.gasTank) return false;
    await removeHistoryTransactions([txId]);
    notifyTxHistoryUpdated();
    return true;
  });
}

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
