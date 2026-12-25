import { fetchTxByHash } from "../forceInclusion/receiptRpc";
import { getTxById, updateTxInHistory } from "../txHistoryStorage";
import { callFingerprint } from "./payload";

/** Null means the RPC has a receipt but the transaction is not yet indexed. */
export async function verifyRemoteReceipt(txId: string, txHash: string, rpcUrl: string) {
  const reviewed = await getTxById(txId);
  if (reviewed?.accountType !== "walletConnect" || !reviewed.remoteCallFingerprint) return true;
  const actual = await fetchTxByHash(rpcUrl, txHash);
  if (!actual) return null;
  if (actual.hash?.toLowerCase() === txHash.toLowerCase() &&
      callFingerprint(actual.from, actual.to, actual.value, actual.input) === reviewed.remoteCallFingerprint) return true;
  await updateTxInHistory(txId, {
    status: "failed", broadcastUncertain: true, completedAt: Date.now(),
    error: "Connected wallet returned a different transaction. Check the hash in your wallet.",
  });
  return false;
}
