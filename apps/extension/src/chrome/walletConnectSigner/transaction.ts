import { callFingerprint, remoteTransaction } from "./payload";
import { startReceiptPolling } from "../forceInclusion/receiptPoller";
import { getPendingTxRequestById, removePendingTxRequest, savePendingTxRequest } from "../requests/pendingTxStorage";
import { enforcePendingRequestAuthorizationAtConfirmation } from "../requests/pendingRequestLifecycle";
import { beginPendingRequestEffectLease } from "../requests/pendingRequestResolution";
import { resolvePinnedAccount } from "../transactions/runtime";
import { isWalletRejection } from "./rejection";
import { addTxToHistory, discardRejectedWalletTransaction, updateTxInHistory } from "../txHistoryStorage";
import type { GasOverrides } from "../transactions/localExecution";
import { signerFor } from "./pairing";

export async function confirmRemoteTransaction(id: string, options: {
  gasOverrides?: GasOverrides; functionName?: string; forceInclusion?: boolean; feePaymentToken?: string; nonce?: unknown;
}) {
  const pending = await getPendingTxRequestById(id);
  if (!pending || pending.accountType !== "walletConnect" || !pending.accountAddress ||
      pending.erc7715PermissionRevokeMeta || pending.delegation7702Meta || pending.replacement || pending.privacyShieldMeta ||
      pending.privacyRagequitMeta || pending.privacyUnshieldMeta || pending.parentBundleId ||
      options.forceInclusion || options.feePaymentToken === "token" || options.nonce != null || pending.tx.nonce != null) {
    return { success: false, error: "Unsupported WalletConnect transaction" };
  }
  const pinned = await resolvePinnedAccount(pending);
  const { tx } = pending;
  if (!pinned.ok || pinned.account.type !== "walletConnect" || pinned.account.compromised ||
      (tx.from && tx.from.toLowerCase() !== pinned.account.address.toLowerCase())) {
    return { success: false, error: "Connected account changed" };
  }
  const send = await signerFor(pinned.account, tx.chainId, "eth_sendTransaction");
  const gas = options.gasOverrides;
  const { reviewed, request } = remoteTransaction(tx, pinned.account.address, gas);
  const lease = beginPendingRequestEffectLease("transaction", id);
  if (!lease) return { success: false, error: "Wallet reset in progress" };
  try {
    const { beginFlight } = await import("./flights");
    await beginFlight("tx", id, pinned.account.id);
    await removePendingTxRequest(id);
    await addTxToHistory({
      id, status: "processing", tx: reviewed,
      remoteCallFingerprint: callFingerprint(reviewed.from, reviewed.to, reviewed.value ?? "0", reviewed.data ?? "0x"),
      origin: pending.origin, favicon: pending.favicon,
      chainName: pending.chainName, chainId: tx.chainId, createdAt: pending.timestamp,
      accountType: "walletConnect", accountId: pending.accountId, functionName: options.functionName,
    });
    const txHash = await send([request], async () => {
      const auth = await enforcePendingRequestAuthorizationAtConfirmation("transaction", pending);
      if (!auth.authorized) throw new Error(auth.error);
    });
    if (typeof txHash !== "string" || !/^0x[0-9a-f]{64}$/i.test(txHash)) {
      throw new Error("Missing transaction hash. Check your wallet before retrying.");
    }
    await updateTxInHistory(id, { status: "pending", txHash }).catch(() => {});
    startReceiptPolling(id, txHash, tx.chainId);
    return { success: true, txHash };
  } catch (cause) {
    const error = cause instanceof Error ? cause.message : "Unable to confirm transaction";
    if (isWalletRejection(error)) {
      await discardRejectedWalletTransaction(id);
      const auth = await enforcePendingRequestAuthorizationAtConfirmation("transaction", pending);
      if (!auth.authorized) return { success: false, error: auth.error };
      await savePendingTxRequest({ ...pending, accountId: pinned.account.id, accountType: "walletConnect", accountAddress: pending.accountAddress });
      return { success: false, error };
    }
    await updateTxInHistory(id, { status: "failed", error, broadcastUncertain: error.includes("before retrying"), completedAt: Date.now() }).catch(() => {});
    return { success: false, error };
  } finally {
    lease.release();
  }
}
