import { getAccountById } from "../accounts/repository";
import { getBundleStatus, updateBundleStatus } from "../batch/bundleStatusStorage";
import { BUNDLE_STATUS, type BundleReceipt, type BundleStatus, type PendingBatchTxRequest } from "../erc5792Types";
import { toBundleReceipt } from "../history/receiptTransport";
import { validateWalletSendCallsPayload } from "../provider/batchValidation";
import { isWalletRejection } from "./rejection";
import { removePendingBatchTxRequest, savePendingBatchTxRequest } from "../requests/pendingBatchTxStorage";
import { enforcePendingRequestAuthorizationAtConfirmation } from "../requests/pendingRequestLifecycle";
import { beginPendingRequestEffectLease } from "../requests/pendingRequestResolution";
import { writeResultToStorage } from "../transactions/runtime";
import { remoteCalls, remoteId } from "./batchPolicy";
import { planRemoteBatch } from "./capabilities";
import { beginFlight, finishFlight } from "./flights";
import { signerFor } from "./pairing";
import { executeRemoteSequence } from "./sequence";
import { trackRemoteBundle } from "./tracking";

export async function confirmRemoteBatch(pending: PendingBatchTxRequest) {
  const { id, params, chainId, accountId, accountAddress, remoteMode } = pending;
  const account = accountId && await getAccountById(accountId);
  const bundle = await getBundleStatus(id);
  if (!account || account.type !== "walletConnect" || account.compromised ||
      account.address.toLowerCase() !== accountAddress?.toLowerCase() ||
      (params.from && params.from.toLowerCase() !== account.address.toLowerCase()) ||
      !remoteMode || pending.intakeStatus || pending.privacyRagequitMeta ||
      !bundle || bundle.status !== BUNDLE_STATUS.PENDING || bundle.remote || bundle.remoteSequence?.tracking || bundle.chainId !== chainId ||
      Number(params.chainId) !== chainId || !validateWalletSendCallsPayload(params).valid) {
    return { success: false, error: "Invalid connected wallet batch" };
  }
  const authorize = async () => {
    const authorization = await enforcePendingRequestAuthorizationAtConfirmation("batchTransaction", pending);
    if (!authorization.authorized) throw new Error(authorization.error);
  };
  const sequential = remoteMode === "sequential";
  const atomic = remoteMode === "atomic";
  // A restored sequential review contains only the calls still awaiting approval.
  const hashes = [...(bundle.txHashes ?? [])];
  const receipts: BundleReceipt[] = [...(bundle.receipts ?? [])];
  const completed = hashes.length;
  if (completed !== (pending.remoteCompleted ?? 0) || receipts.length !== completed ||
      (completed && !sequential) || receipts.some((r, i) => r.status !== "0x1" || r.transactionHash !== hashes[i])) {
    return { success: false, error: "Batch progress changed. Check Activity." };
  }
  let submitted: BundleStatus["remoteSequence"];
  // Native/atomic phone batches may never produce a local transaction row.
  let remoteHistoryId: string | undefined;
  let consumed = false;
  const lease = beginPendingRequestEffectLease("batchTransaction", id);
  if (!lease) return { success: false, error: "Wallet reset in progress" };
  try {
    await authorize();
    // A partially submitted sequence must never switch execution transports.
    if (params.atomicRequired && !atomic) return { success: false, error: "Atomic execution required" };
    if (!completed && !atomic) {
      const next = await planRemoteBatch(account, params);
      if (next !== remoteMode) {
        // No live grant means reconnect, not a downgrade to sequential.
        await signerFor(account, chainId, next === "native" ? "wallet_sendCalls" : "eth_sendTransaction");
        const { refreshRemoteBatchModes } = await import("../requests/pendingBatchTxStorage");
        await refreshRemoteBatchModes(account.id, account.address, id => id === chainId ? next === "native" : undefined);
        return { success: false, error: "Wallet capabilities changed. Review the updated batch." };
      }
    }
    const send = await signerFor(account, chainId, sequential ? "eth_sendTransaction" : "wallet_sendCalls");
    if (atomic && await planRemoteBatch(account, params) !== "atomic") {
      return { success: false, error: "Atomic execution unavailable" };
    }
    await beginFlight("batchTx", id, account.id);
    await removePendingBatchTxRequest(id);
    consumed = true;
    if (!sequential) {
      const calls = remoteCalls(params, account.address, chainId, atomic);
      const result = await send([calls], authorize);
      const remote = { accountId: account.id, binding: account.sessionBinding, id: remoteId(result), count: calls.calls.length };
      await updateBundleStatus(id, { remote, atomic });
      void trackRemoteBundle(id);
    } else {
      const entries = params.calls.map(call => ({
        tx: { chainId, from: account.address, to: call.to!, value: call.value, data: call.data },
        origin: pending.origin, favicon: pending.favicon,
      }));
      const result = await executeRemoteSequence(account, entries, pending.chainName, undefined, {
        async authorize() {
          void chrome.runtime.sendMessage({ type: "remoteBatchProgress", id, step: hashes.length - completed + 1 }).catch(() => {});
          await authorize();
        },
        async submitted(hash, fingerprint) {
          hashes.push(hash);
          submitted = { count: completed + entries.length, fingerprint };
          await updateBundleStatus(id, { txHash: hash, txHashes: [...hashes], remoteSequence: submitted });
        },
        async received(receipt) {
          receipts.push(toBundleReceipt(receipt));
          await updateBundleStatus(id, { receipts: [...receipts] });
        },
      });
      remoteHistoryId = result.txIds?.at(-1);
      if (result.error) throw new Error(result.error);
      await updateBundleStatus(id, { status: BUNDLE_STATUS.CONFIRMED, remoteSequence: undefined, completedAt: Date.now() });
    }
    await writeResultToStorage("batchTxResult:" + id, { success: true, txHash: hashes.at(-1) }).then(() => finishFlight("batchTx", id)).catch(() => {});
    return { success: true, remoteHistoryId };
  } catch (cause) {
    let error = cause instanceof Error ? cause.message : "Connected wallet unavailable";
    if (submitted && hashes.length > receipts.length) {
      // A missing receipt is not a failed send. Stop the sequence, keep the
      // submitted hash observable, and never queue the unsent suffix.
      const txHash = hashes.at(-1);
      await updateBundleStatus(id, {
        txHash, txHashes: hashes, remoteSequence: { ...submitted, tracking: true }, error,
      });
      void trackRemoteBundle(id);
      await writeResultToStorage("batchTxResult:" + id, { success: true, txHash });
      await finishFlight("batchTx", id);
      return { success: true, remoteHistoryId };
    }
    if (consumed && isWalletRejection(error)) {
      try {
        await authorize();
        await savePendingBatchTxRequest({
          ...pending, accountId: account.id, accountAddress: account.address, accountType: account.type,
          remoteCompleted: hashes.length,
          params: { ...params, calls: params.calls.slice(hashes.length - completed) },
        });
        await finishFlight("batchTx", id).catch(() => {});
        return { success: false, error };
      } catch (restoreError) {
        error = restoreError instanceof Error ? restoreError.message : "Could not restore batch";
      }
    }
    if (consumed) {
      const status = receipts.some(r => r.status === "0x1") ? BUNDLE_STATUS.PARTIAL_REVERT :
        receipts.length ? BUNDLE_STATUS.REVERTED : BUNDLE_STATUS.OFFCHAIN_FAILURE;
      await updateBundleStatus(id, { status, error, remoteSequence: undefined, completedAt: Date.now() });
      await writeResultToStorage("batchTxResult:" + id, { success: false, error });
      await finishFlight("batchTx", id);
    }
    return { success: false, error };
  } finally {
    lease.release();
  }
}
