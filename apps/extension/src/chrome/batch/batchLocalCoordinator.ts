import { type EoaSigningMaterial } from "../eoaExecution/signer";
import type { PendingBatchTxRequest } from "../erc5792Types";
import type { GasEstimate } from "../gasEstimation";
import type { PendingRequestEffectLease } from "../requests/pendingRequestResolution";
import {
  processAtomic7702LocalBatch,
  type AtomicBatchHistoryMeta,
  type AtomicBatchReview,
} from "./batchAtomic7702Execution";
import {
  trackAtomicBundleCompletion,
  trackNonAtomicBundleCompletion,
} from "./batchCompletionTracking";
import { confirmLocalBatchWithExecutors } from "./batchLocalConfirmation";
import { authorizePendingLocalBatchBroadcast } from "./batchLocalAuthorization";
import { processSequentialLocalBatch } from "./batchSequentialExecution";
import { processSingleLocalBatch } from "./batchSingleExecution";

export async function handleConfirmBatchTransactionPK(
  bundleId: string,
  password: string,
  tabId?: number,
  functionNames?: string[],
  precomputedGasEstimates?: GasEstimate[],
  forceInclusion?: boolean,
  feePaymentToken?: "native" | "token",
  feePaymentQuoteId?: string,
  reviewedDelegation?: import("../delegation/review").DelegationReview,
): Promise<{ success: boolean; error?: string }> {
  return confirmLocalBatchWithExecutors(
    {
      processSingle: processSingleLocalBatch,
      processNonAtomic: (...args) =>
        processSequentialLocalBatch(trackNonAtomicBundleCompletion, ...args),
      processAtomic7702: processBatchTransactionAtomic7702InBackground,
    },
    bundleId,
    password,
    tabId,
    functionNames,
    precomputedGasEstimates,
    forceInclusion,
    feePaymentToken,
    feePaymentQuoteId,
    reviewedDelegation,
  );
}

/** Public atomic executor reused by the internal swap surface. */
export async function processBatchTransactionAtomic7702InBackground(
  bundleId: string,
  pending: PendingBatchTxRequest,
  account: { id: string; address: string; type: string },
  privateKey: EoaSigningMaterial,
  delegate: `0x${string}`,
  needsAuthorization: boolean,
  functionNames?: string[],
  precomputedGasEstimates?: GasEstimate[],
  historyMeta?: AtomicBatchHistoryMeta,
  effectLease?: PendingRequestEffectLease,
  review?: AtomicBatchReview,
) {
  return processAtomic7702LocalBatch(
    {
      authorizeBeforeBroadcast: authorizePendingLocalBatchBroadcast,
      trackCompletion: trackAtomicBundleCompletion,
    },
    bundleId,
    pending,
    account,
    privateKey,
    delegate,
    needsAuthorization,
    functionNames,
    precomputedGasEstimates,
    historyMeta,
    effectLease,
    review,
  );
}
