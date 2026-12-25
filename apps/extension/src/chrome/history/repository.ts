import { notifyTxHistoryUpdated, TX_HISTORY_LOCK_KEY } from "./notifications";
import { initialHistoryNote } from "./notes";
import { reconcileRefillStage } from "./refillPolicy";
import { withStorageLock } from "../storageLock";
import {
  putHistoryTransaction, queryHistoryPage, readAllHistoryTransactions,
  readHistoryTransaction, updateHistoryTransaction,
} from "./database";
import { selectHistoryGasData } from "./gasDataPolicy";
import type { CompletedTransaction } from "./types";
import type { TxHistoryCursor, TxHistoryPage } from "./queryTypes";

/** Legacy key retained only as the idempotent IndexedDB migration source. */
export const TX_HISTORY_KEY = "txHistory";
export { notifyTxHistoryUpdated, TX_HISTORY_LOCK_KEY } from "./notifications";

/** Compatibility read for recovery and settings; Activity uses cursor pages. */
export async function getTxHistory(): Promise<CompletedTransaction[]> {
  return readAllHistoryTransactions();
}

export async function getTxHistoryPage(options: {
  ownerAddress?: string;
  chainId?: number | null;
  cursor?: TxHistoryCursor | null;
  matches?: (row: CompletedTransaction) => boolean;
  limit?: number;
}): Promise<TxHistoryPage> {
  return queryHistoryPage(options);
}

export async function addTxToHistory(
  tx: CompletedTransaction,
  requestId = tx.id,
): Promise<CompletedTransaction> {
  return withStorageLock(TX_HISTORY_LOCK_KEY, async () => {
    const existing = await readHistoryTransaction(tx.id, true);
    if (existing) return existing;
    // An unavailable session must never block publication of a transaction.
    const note = tx.note ?? await initialHistoryNote(requestId).catch(() => undefined);
    if (note) tx = { ...tx, note };
    if (tx.status === "pending" && tx.txHash) tx = { ...tx, pendingSince: tx.pendingSince ?? Date.now() };
    await putHistoryTransaction(tx);
    notifyTxHistoryUpdated(tx);
    return tx;
  });
}
/** Recovery-facing name for the repository's idempotent add primitive. */
export const addTxToHistoryIfAbsent = addTxToHistory;
export async function updateTxInHistory(
  txId: string, updates: Partial<CompletedTransaction>,
  expectedStatus?: CompletedTransaction["status"],
): Promise<void> {
  return withStorageLock(TX_HISTORY_LOCK_KEY, async () => {
    const current = await readHistoryTransaction(txId, true);
    if (!current || (expectedStatus && current.status !== expectedStatus)) return;
    updates = reconcileRefillStage(current, updates);
    const hash = updates.txHash ?? current.txHash;
    if ((updates.status ?? current.status) === "pending" && hash &&
        (current.status !== "pending" || hash !== current.txHash)) {
      updates = { ...updates, pendingSince: Date.now() };
    }
    const protectedUpdates = Object.prototype.hasOwnProperty.call(updates, "gasData")
      ? {
          ...updates,
          gasData: selectHistoryGasData(current, updates.gasData),
        }
      : updates;
    const updated = await updateHistoryTransaction(txId, protectedUpdates);
    if (updated) notifyTxHistoryUpdated(updated, Object.keys(updates));
  });
}

export async function getTxById(txId: string): Promise<CompletedTransaction | null> {
  return readHistoryTransaction(txId, true);
}

export async function getProcessingTxs(): Promise<CompletedTransaction[]> {
  const history = await getTxHistory();
  return history.filter((tx) => tx.status === "processing");
}

export async function getPendingConfirmationTxs(): Promise<CompletedTransaction[]> {
  const history = await getTxHistory();
  return history.filter((tx) => tx.status === "pending" && tx.txHash);
}
