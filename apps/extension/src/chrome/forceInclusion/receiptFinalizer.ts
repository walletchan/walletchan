import { getRpcUrl } from "../transactions/rpcConfig";
import { getTxById, updateTxInHistory } from "../txHistoryStorage";
import { shouldRetainUnobservedBroadcast } from "./broadcastPolicy";
import { applyReceiptToHistory } from "./receiptHistory";
import { showReceiptNotification } from "./receiptNotification";
import { fetchLatestAccountNonce, fetchReceipt, fetchTxByHash } from "./receiptRpc";
import { maybeAdvanceSplitBundle } from "./receiptSideEffects";
import { recordPrivacyTransactionDropped } from "./privacyDropMirrors";

const DROPPED_NOT_FOUND_THRESHOLD = 3;
const DROPPED_MIN_AGE_MS = 60_000;
const notFoundCounts = new Map<string, number>();
export function clearReceiptObservationState(txId: string): void {
  notFoundCounts.delete(txId);
}
export async function checkAndFinalizeReceipt(
  txId: string, txHash: string, chainId: number,
  signedGasLimit?: bigint | string,
  mode: "normal" | "receiptOnly" | "final" = "normal",
): Promise<boolean | null> {
  const rpcUrl = await getRpcUrl(chainId);
  try {
    const lookup = rpcUrl && fetchReceipt(rpcUrl, txHash);
    const receipt = lookup && await (mode === "final" ? lookup.catch(() => null) : lookup);
    if (receipt && rpcUrl) {
      const verified = await (await import("../walletConnectSigner/receipt")).verifyRemoteReceipt(txId, txHash, rpcUrl);
      if (verified !== true) return verified;
      notFoundCounts.delete(txId);
      return applyReceiptToHistory(txId, txHash, chainId, receipt, { rpcUrl, signedGasLimit });
    }
    if (mode === "final") return markTransactionDropped(txId, txHash, chainId, true);
    if (mode === "receiptOnly" || !rpcUrl) return null;
    const transaction = await fetchTxByHash(rpcUrl, txHash);
    if (transaction === null) {
      return evaluateMissingTransaction(txId, txHash, chainId, rpcUrl);
    }
    notFoundCounts.delete(txId);
    const tx = await getTxById(txId);
    if (tx?.broadcastUncertain) {
      await updateTxInHistory(txId, { broadcastUncertain: false });
    }
  } catch {
    // RPC failures are indistinguishable from a receipt not being available yet.
  }
  return null;
}

async function evaluateMissingTransaction(
  txId: string, txHash: string, chainId: number,
  rpcUrl: string,
): Promise<boolean | null> {
  const tx = await getTxById(txId);
  if (shouldRetainUnobservedBroadcast(tx, txHash)) {
    notFoundCounts.delete(txId);
    return null;
  }
  if (typeof tx?.tx.nonce === "number") {
    const latestNonce = await fetchLatestAccountNonce(rpcUrl, tx.tx.from).catch(
      () => null,
    );
    if (latestNonce !== null && latestNonce > BigInt(tx.tx.nonce)) {
      return markTransactionDropped(txId, txHash, chainId);
    }
  }
  const age = tx ? Date.now() - (tx.gasTank?.broadcastAt ?? tx.createdAt) : 0;
  if (age <= DROPPED_MIN_AGE_MS) return null;
  const count = (notFoundCounts.get(txId) ?? 0) + 1;
  notFoundCounts.set(txId, count);
  if (count < DROPPED_NOT_FOUND_THRESHOLD) return null;
  notFoundCounts.delete(txId);
  return markTransactionDropped(txId, txHash, chainId);
}

async function markTransactionDropped(
  txId: string, txHash: string, chainId: number, timedOut = false,
): Promise<false | null> {
  const current = await getTxById(txId);
  if (current?.status !== "pending" || current.txHash !== txHash) return null;
  await updateTxInHistory(txId, {
    status: "dropped",
    error: timedOut ? "No confirmation within 15 minutes. Check the explorer before retrying." : "Transaction dropped from the mempool",
    completedAt: Date.now(),
  }, "pending");
  await recordPrivacyTransactionDropped(txId, txHash);
  await showReceiptNotification(txId, txHash, chainId, false, timedOut ? "timeout" : "dropped");
  await maybeAdvanceSplitBundle(txId, txHash, "dropped");
  return false;
}
