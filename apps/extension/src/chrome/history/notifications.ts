import type { CompletedTransaction } from "./types";

export const TX_HISTORY_LOCK_KEY = `history:indexeddb`;
export function notifyTxHistoryUpdated(
  updatedTx?: CompletedTransaction,
  changedKeys?: string[],
): void {
  const message: Record<string, unknown> = { type: "txHistoryUpdated" };
  if (updatedTx) {
    message.txId = updatedTx.id;
    message.ownerAddress = updatedTx.tx.from.toLowerCase();
    message.chainId = updatedTx.chainId;
  }
  if (changedKeys) message.changedKeys = changedKeys;
  chrome.runtime.sendMessage(message).catch(() => {
    // Open extension views are optional.
  });
}
