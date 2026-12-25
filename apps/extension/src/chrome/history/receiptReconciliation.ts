import { runHistoryRepair } from "./receiptWork";
import { FLASHBLOCKS_CHAIN_IDS } from "../../constants/networks";
import { isHistoryOuterGasPayer } from "./nativeGasPayerPolicy";
import { getTxById } from "./repository";
import { reconcileReceiptDerivedHistory } from "./receiptReconciliationWorker";
import type { CompletedTransaction } from "./types";

export function shouldReconcileReceiptDerivedHistory(
  tx: Pick<
    CompletedTransaction,
    | "status"
    | "txHash"
    | "tx"
    | "assetChanges"
    | "chainId"
    | "erc20FeePayment"
  >,
): boolean {
  const repairableStatus = tx.status === "success" ||
    (tx.status === "failed" && !!tx.erc20FeePayment);
  if (!repairableStatus || !tx.txHash || !tx.tx.from) return false;
  return (
    (!!tx.erc20FeePayment && !tx.erc20FeePayment.amountWei) ||
    tx.assetChanges?.version !== 2 || FLASHBLOCKS_CHAIN_IDS.has(tx.chainId)
  );
}

export async function queueReceiptDerivedHistoryReconciliation(
  txId: string,
): Promise<{ success: boolean; queued?: boolean; error?: string }> {
  const tx = await getTxById(txId);
  if (!tx) return { success: false, error: "Transaction not found" };
  const repairableStatus = tx.status === "success" ||
    (tx.status === "failed" && !!tx.erc20FeePayment);
  if (!repairableStatus || !tx.txHash || !tx.tx.from) {
    return { success: false, error: "Transaction is not backfillable" };
  }
  if (!shouldReconcileReceiptDerivedHistory(tx)) {
    return { success: true, queued: false };
  }

  const { txHash, chainId } = tx;
  const queued = runHistoryRepair(txId, chainId, txHash, async joined => {
    const current = joined ? await getTxById(txId) : tx;
    if (!current || current.chainId !== chainId || current.txHash !== txHash ||
        !shouldReconcileReceiptDerivedHistory(current)) return;
    // A concurrent finalizer already verified this exact receipt, even on
    // Flashblocks. Repair if its extraction failed or fee settlement is missing.
    if (joined && current.assetChanges?.version === 2 && current.gasData &&
        (!current.erc20FeePayment || current.erc20FeePayment.amountWei)) return;
    await reconcileReceiptDerivedHistory(
      txId, txHash, chainId, current.tx.from, isHistoryOuterGasPayer(current),
      current.erc20FeePayment, current.userOperationHash,
    );
  });
  return { success: true, queued };
}
