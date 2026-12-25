import { retryInputs, type RetryForm } from "@/chrome/history/refillRetry";
import { RetrySwapContext, UnlockRefillContext } from "./TransactionMeta";
import { memo, useEffect, useState } from "react";
import type { CompletedTransaction } from "@/chrome/txHistoryStorage";
import { TxDetailController } from "@/components/TransactionDetails/TxDetailController";
import { isPrivacyShieldCompliancePending } from "@/lib/privacyShieldLifecycle";

// Extension messages clone every field. Preserve unchanged inputs so a status
// update cannot restart metadata and price requests for the same transfers.
function reuseChanges(previous: CompletedTransaction, fresh: CompletedTransaction) {
  if (previous.txHash !== fresh.txHash || previous.chainId !== fresh.chainId) return fresh;
  const next = { ...fresh };
  for (const key of ["assetChanges", "destAssetChanges"] as const) {
    if (previous[key] && JSON.stringify(previous[key]) === JSON.stringify(fresh[key])) {
      next[key] = previous[key];
    }
  }
  return next;
}

const PRIVACY_STATUS_REFRESH_MS = 120_000;

export interface TxDetailScreenProps {
  tx: CompletedTransaction;
  onBack: () => void;
  onUnshield?: () => void;
  retryAccount?: {id:string; address:string};
  onRetrySwap?: (form:RetryForm) => void;
  onUnlockRefill?: () => void;
}

/** Full-screen host for the existing transaction-detail controller/content. */
function TxDetailScreen({ tx, onBack, onUnshield, retryAccount, onRetrySwap, onUnlockRefill }: TxDetailScreenProps) {
  const [currentTx, setCurrentTx] = useState(tx);

  useEffect(() => setCurrentTx(tx), [tx]);

  useEffect(() => {
    let revision = 0;
    const refresh = () => {
      const request = ++revision;
      chrome.runtime.sendMessage(
        { type: "getTxHistoryItem", txId: tx.id },
        (fresh: CompletedTransaction | null | undefined) => {
          if (request === revision && fresh?.id === tx.id) setCurrentTx(prev => reuseChanges(prev, fresh));
        },
      );
    };
    const onMessage = (message: { type?: string; txId?: string }) => {
      if (message.type === "txHistoryUpdated" && (!message.txId || message.txId === tx.id)) refresh();
    };

    chrome.runtime.onMessage.addListener(onMessage);
    // A worker update can land between the initial history read and mounting this screen.
    refresh();
    return () => { revision++; chrome.runtime.onMessage.removeListener(onMessage); };
  }, [tx.id]);

  useEffect(() => {
    if (currentTx.status !== "pending" || !currentTx.txHash) return;
    const checkReceipt = () => {
      chrome.runtime.sendMessage({
        type: "checkPendingTxReceipt",
        txId: currentTx.id,
        txHash: currentTx.txHash,
        chainId: currentTx.chainId,
      });
    };

    checkReceipt();
    const interval = window.setInterval(checkReceipt, 5_000);
    return () => window.clearInterval(interval);
  }, [
    currentTx.chainId,
    currentTx.id,
    currentTx.status,
    currentTx.txHash,
  ]);

  useEffect(() => {
    const state = currentTx.privacyShieldMeta?.state;
    if (!state || !isPrivacyShieldCompliancePending(state)) return;
    const refreshPrivacyStatus = () => {
      void chrome.runtime.sendMessage({ type: "privacySyncShield" });
    };
    refreshPrivacyStatus();
    const interval = window.setInterval(
      refreshPrivacyStatus,
      PRIVACY_STATUS_REFRESH_MS,
    );
    return () => window.clearInterval(interval);
  }, [currentTx.privacyShieldMeta?.state]);

  const retry = retryInputs(currentTx, retryAccount?.id, retryAccount?.address);
  return (
    <UnlockRefillContext.Provider value={onUnlockRefill}>
      <RetrySwapContext.Provider value={retry && onRetrySwap ? () => onRetrySwap(retry) : undefined}>
        <TxDetailController isOpen onClose={onBack} onUnshield={onUnshield}
          tx={currentTx} presentation="screen" />
      </RetrySwapContext.Provider>
    </UnlockRefillContext.Provider>
  );
}

export default memo(TxDetailScreen);
