/** Atomic EIP-7702 + ERC-7821 local batch execution. */
import { assertAutomaticEip7702AuthorizationAllowed } from "../delegatedAuthorityPolicy";
import { getOnchainDelegate, readOnchainDelegate } from "../../utils/delegationResolution";
import { getStoredResolvedChainById } from "../../lib/chains";
import { bumpGasForEip7702Auth } from "../gasEstimation";
import { encodeBatchCalls, omitOuterValueForEip7702 } from "./batchTxEncoding";
import { fetchAndStoreBatchGasData } from "./batchGasEnrichment";
import { handleBatchFailure } from "./batchFailure";
import { processingBundleIds } from "./batchExecutionRuntime";
import { signAndBroadcastTransaction, signEip7702Authorization } from "../localSigner";
import { getNextNonce, releaseUnusedNonce, resetNonce } from "../forceInclusion/nonceManager";
import { enforcePendingRequestAuthorizationAtConfirmation } from "../requests/pendingRequestLifecycle";
import { guardPendingRequestEffectLease, type PendingRequestEffectLease } from "../requests/pendingRequestResolution";
import { writeResultToStorage } from "../transactions/runtime";
import { applyReceiptToHistory, startReceiptPolling } from "../forceInclusion/receiptPoller";
import { addTxToHistory, updateTxInHistory, type CompletedTransaction } from "../txHistoryStorage";
import { updateBundleStatus } from "./bundleStatusStorage";
import { BUNDLE_STATUS, type PendingBatchTxRequest } from "../erc5792Types";

export interface Atomic7702ExecutionDependencies {
  authorizeBeforeBroadcast: (pending: PendingBatchTxRequest, account: { id: string; address: string; type: string }, beginEffect: () => void) => Promise<void>;
  trackCompletion: (bundleId: string, txHash: string, pending: PendingBatchTxRequest) => Promise<void>;
}

export interface AtomicBatchHistoryMeta {
  swapMeta?: import("../txHistoryStorage").SwapMeta;
  bridge?: import("../txHistoryStorage").BridgeMeta;
}

export interface AtomicBatchReview {
  onchainDelegate: string | null;
  assertCurrent: () => void;
}

export async function processAtomic7702LocalBatch(
  dependencies: Atomic7702ExecutionDependencies,
  bundleId: string,
  pending: PendingBatchTxRequest,
  account: { id: string; address: string; type: string },
  privateKey: `0x${string}`,
  delegate: `0x${string}`,
  needsAuthorization: boolean,
  functionNames?: string[],
  precomputedGasEstimates?: import("../gasEstimation").GasEstimate[],
  historyMeta?: AtomicBatchHistoryMeta,
  effectLease?: PendingRequestEffectLease,
  review?: AtomicBatchReview,
): Promise<{ success: boolean; error?: string }> {
  const { calls } = pending.params;
  const chainId = pending.chainId;
  const fromAddr = account.address;
  const effectGuard = guardPendingRequestEffectLease(effectLease);

  let resolvedChain: Awaited<ReturnType<typeof getStoredResolvedChainById>>;
  try {
    resolvedChain = await getStoredResolvedChainById(chainId);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to resolve chain";
    await handleBatchFailure(bundleId, pending, message);
    effectGuard.releaseIfSafe();
    processingBundleIds.delete(bundleId);
    return { success: false, error: message };
  }
  const rpcUrl = resolvedChain?.rpcUrl;
  const customChainMeta = resolvedChain?.isCustom
    ? {
        name: resolvedChain.name,
        nativeCurrency: resolvedChain.nativeCurrency,
        explorer: resolvedChain.explorer || undefined,
      }
    : undefined;

  const displayName = functionNames?.length
    ? `Batch: ${functionNames.join(", ")}`
    : `Batch (${calls.length} calls)`;

  let outerBatchTx: ReturnType<typeof omitOuterValueForEip7702> | null = null;
  try {
    // ERC-7821 calldata, target = the EOA itself (which becomes a smart account
    // for the duration of this tx via the 7702 delegation designator).
    const batchTx = encodeBatchCalls(calls, fromAddr);
    outerBatchTx = omitOuterValueForEip7702(batchTx);

    // Single bundle-level tx history entry — atomic means one onchain tx, one
    // hash, one explorer link, just like Bankr atomic batches.
    //
    // Keep metadata in the initial object literal. The service-worker production
    // build minifies with Terser; it folded the previous conditional spreads to
    // `...{}` and also removed late property assignment before this object
    // escaped to chrome.storage, dropping bridge/swap metadata before storage.
    const historyEntry: CompletedTransaction = {
      id: bundleId,
      status: "processing",
      tx: {
        from: fromAddr,
        to: outerBatchTx.to,
        data: outerBatchTx.data,
        value: outerBatchTx.value,
        chainId,
      },
      origin: pending.origin,
      favicon: pending.favicon,
      chainName: pending.chainName,
      chainId,
      createdAt: pending.timestamp,
      accountType: account.type as "privateKey" | "seedPhrase",
      functionName: displayName,
      accountId: pending.accountId,
      privacyRagequitMeta: pending.privacyRagequitMeta ? { version: 1 } : undefined,
      swapMeta: historyMeta?.swapMeta,
      bridge: historyMeta?.bridge,
    };
    await addTxToHistory(historyEntry);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    await handleBatchFailure(bundleId, pending, message);
    effectLease?.release();
    processingBundleIds.delete(bundleId);
    return { success: false, error: message };
  }

  let reserved: number | undefined;
  let submittedHash: string | undefined;
  try {
    if (!outerBatchTx) {
      throw new Error("Failed to encode batch transaction");
    }

    // Reserve the nonce for our tx. If we also need to bundle an authorization,
    // that auth must reference EOA.nonce AFTER this tx is included — which is
    // txNonce + 1 (the EOA's nonce is bumped by inclusion before the auth list
    // is processed; see EIP-7702 "authorization processing" section).
    const txNonce = await getNextNonce(fromAddr, chainId);
    reserved = txNonce;

    // Wallet-initiated reviews bind both the existing delegation and whether
    // a new authorization was shown. Never silently repair a changed review.
    const assertReviewedDelegation = async () => {
      if (!review) return;
      if (!rpcUrl) throw Error("Cannot verify smart account delegation");
      const current = await readOnchainDelegate(rpcUrl, chainId, fromAddr as `0x${string}`);
      if (!current.ok || current.delegate?.toLowerCase() !== review.onchainDelegate?.toLowerCase()) {
        throw Error("Smart account delegation changed or could not be verified. Review again.");
      }
      review.assertCurrent();
    };
    if (review) {
      await assertReviewedDelegation();
    } else if (!needsAuthorization && rpcUrl) {
      // Legacy dapp batches retain their canonical-only repair policy. A
      // self-call to an undelegated EOA would otherwise silently do nothing.
      try {
        const onchain = await getOnchainDelegate(rpcUrl, chainId, fromAddr as `0x${string}`);
        if (!onchain || onchain.toLowerCase() !== delegate.toLowerCase()) {
          console.warn(
            "[atomic-7702] onchain delegate changed between resolve and broadcast — re-authorizing",
            { expected: delegate, actual: onchain },
          );
          needsAuthorization = true;
        }
      } catch (err) {
        // RPC blip during re-check — bundle an auth tuple defensively. The
        // overhead is ~25k gas; the alternative is a silent no-op tx.
        console.warn(
          "[atomic-7702] onchain delegate re-check failed — re-authorizing defensively",
          err,
        );
        needsAuthorization = true;
      }
    }

    let authorizationList:
      | readonly import("viem").SignedAuthorization[]
      | undefined;
    if (needsAuthorization) {
      assertAutomaticEip7702AuthorizationAllowed(delegate);
      const auth = await signEip7702Authorization(privateKey, {
        contractAddress: delegate,
        chainId,
        nonce: txNonce + 1,
        rpcUrl,
        customChainMeta,
      });
      authorizationList = [auth];
    }

    // Use the UI's wrapped atomic estimate exactly when present. That is the
    // value the user reviewed, and it already includes ERC-7821 wrapper cost
    // plus any 7702 state-override behavior. If an older caller passes per-call
    // estimates, sum them without an extra hidden multiplier so signed gas still
    // matches the values shown to the user as closely as that legacy shape allows.
    const summedFromEstimates = precomputedGasEstimates?.reduce(
      (acc, e) => acc + (Number(e?.gasLimit) || 0),
      0,
    );
    // Conservative fallback when the UI didn't precompute. eth_estimateGas can
    // fail on a not-yet-delegated EOA (no code to execute) and the authorization
    // adds ~25k gas of its own, so be generous.
    const fallbackGas = 120_000 * calls.length + 80_000;
    let gasHex =
      summedFromEstimates && summedFromEstimates > 0
        ? `0x${Math.ceil(summedFromEstimates).toString(16)}`
        : `0x${fallbackGas.toString(16)}`;
    // When we're bundling an authorization tuple, neither the UI's
    // state-override simulation nor the fallback above sees the auth's
    // intrinsic cost — it gets added at chain-side intake. Bump with the
    // shared helper so non-standard-gas chains (MegaETH) don't trip
    // "intrinsic gas too low" the way the single Set/Revoke path did.
    if (needsAuthorization) {
      gasHex = `0x${bumpGasForEip7702Auth(
        chainId,
        BigInt(gasHex),
        1,
      ).toString(16)}`;
    }

    // Pick max(maxFeePerGas) and max(maxPriorityFeePerGas) across the
    // per-call estimates as a single combined fee — the atomic path runs
    // every call in one tx, so we use the most aggressive fee.
    let maxFeePerGas: string | undefined;
    let maxPriorityFeePerGas: string | undefined;
    for (const est of precomputedGasEstimates ?? []) {
      if (est?.maxFeePerGas) {
        if (!maxFeePerGas || BigInt(est.maxFeePerGas) > BigInt(maxFeePerGas)) {
          maxFeePerGas = est.maxFeePerGas;
        }
      }
      if (est?.maxPriorityFeePerGas) {
        if (
          !maxPriorityFeePerGas ||
          BigInt(est.maxPriorityFeePerGas) > BigInt(maxPriorityFeePerGas)
        ) {
          maxPriorityFeePerGas = est.maxPriorityFeePerGas;
        }
      }
    }

    const authorization =
      await enforcePendingRequestAuthorizationAtConfirmation(
        "batchTransaction",
        pending,
      );
    if (!authorization.authorized) {
      throw new Error(authorization.error);
    }

    review?.assertCurrent();
    const result = await signAndBroadcastTransaction(
      privateKey,
      {
        from: fromAddr,
        to: outerBatchTx.to,
        data: outerBatchTx.data,
        value: outerBatchTx.value,
        chainId,
        nonce: txNonce,
        gas: gasHex,
        maxFeePerGas,
        maxPriorityFeePerGas,
        ...(authorizationList ? { type: "eip7702", authorizationList } : {}),
      },
      rpcUrl,
      customChainMeta,
      async () => {
        if (review) await assertReviewedDelegation();
        await dependencies.authorizeBeforeBroadcast(pending, account, () => {
          review?.assertCurrent();
          effectGuard.beginEffect();
        });
      },
    );
    effectGuard.settleEffect();

    const txHash = result.txHash;
    submittedHash = txHash;
    if (pending.privacyRagequitMeta) {
      const { recordPrivacyRagequitBatchSubmitted } = await import(
        "../privacy/ragequit/lifecycle"
      );
      await recordPrivacyRagequitBatchSubmitted(pending, txHash);
    }

    let warning = result.broadcastUncertain ? "Broadcast unconfirmed. Check Activity." : undefined;
    if (result.receipt) {
      const success = await applyReceiptToHistory(bundleId, txHash, chainId, result.receipt, {
        rpcUrl,
        signedGasLimit: result.signedGasLimit,
      });
      if (!success) warning = "Transaction reverted onchain";
      await updateBundleStatus(bundleId, {
        status: success ? BUNDLE_STATUS.CONFIRMED : BUNDLE_STATUS.REVERTED,
        txHash,
        completedAt: Date.now(),
      });
    } else {
      await updateTxInHistory(bundleId, {
        status: "pending",
        txHash,
        broadcastUncertain: result.broadcastUncertain === true,
      });
      await updateBundleStatus(bundleId, {
        status: BUNDLE_STATUS.PENDING,
        txHash,
      });
      startReceiptPolling(bundleId, txHash, chainId);
      // applyReceiptToHistory (called by the poller) only updates tx history.
      // Mirror its terminal status onto the bundle status so the dapp's
      // wallet_getCallsStatus polling sees CONFIRMED / REVERTED.
      void dependencies.trackCompletion(bundleId, txHash, pending);
    }

    fetchAndStoreBatchGasData(bundleId, txHash, chainId);

    await writeResultToStorage(`batchTxResult:${bundleId}`, {
      success: true,
      txHash,
    });
    return { success: true, error: warning };
  } catch (error) {
    if (review && submittedHash) {
      startReceiptPolling(bundleId, submittedHash, chainId);
      return { success: true, error: "Submitted, but history update failed. Check Activity." };
    }
    if (!review) resetNonce(fromAddr, chainId);
    else if (reserved !== undefined) releaseUnusedNonce(fromAddr, chainId, reserved);
    const message = error instanceof Error ? error.message : "Unknown error";
    await handleBatchFailure(bundleId, pending, message);
    return { success: false, error: message };
  } finally {
    effectGuard.releaseIfSafe();
    processingBundleIds.delete(bundleId);
  }
}

// ---------------------------------------------------------------------------
