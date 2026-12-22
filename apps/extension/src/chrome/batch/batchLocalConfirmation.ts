import type { AtomicBatchReview } from "./batchAtomic7702Execution";
import { captureGridPlus7702Guard } from "../gridplus/executionPolicy";
import { matchesDelegationReview, type DelegationReview } from "../delegation/review";
import { createEoaFeePaymentSigner } from "../feePayment/signing";
import { resolveEoaExecutionSigner, type EoaSigningMaterial } from "../eoaExecution/signer";
import { rescueOnly } from "@/chrome/rescue/policy";
import { hasAccountTypeCapability, isEoa7702ExecutionAccount } from "../hardware/accountCapabilities";
/** Local signer credential restoration and batch execution path selection. */
import { getAccountById } from "../accountStorage";
import { resolveActiveDelegate } from "../../utils/delegationResolution";
import { handleBatchFailure } from "./batchFailure";
import { getStoredResolvedChainById } from "../../lib/chains";
import { updateBundleStatus } from "./bundleStatusStorage";
import { processingBundleIds } from "./batchExecutionRuntime";
import type { PendingBatchTxRequest } from "../erc5792Types";
import { removePendingBatchTxRequest, getPendingBatchTxRequestById } from "../requests/pendingBatchTxStorage";
import { enforcePendingRequestAuthorizationAtConfirmation } from "../requests/pendingRequestLifecycle";
import { beginPendingRequestEffectLease, type PendingRequestEffectLease } from "../requests/pendingRequestResolution";
import type { GasEstimate } from "../gasEstimation";
import { resolveLocalBatchForceInclusion } from "./batchForceInclusionPolicy";
import { resolveLocalBatchPrivateKey } from "./batchLocalKeyRecovery";

type LocalBatchAccount = { id: string; address: string; type: string };
export interface LocalBatchExecutors {
  processSingle: (bundleId: string, pending: PendingBatchTxRequest, account: LocalBatchAccount, key: EoaSigningMaterial, names?: string[], gas?: GasEstimate[], lease?: PendingRequestEffectLease) => void;
  processNonAtomic: (bundleId: string, pending: PendingBatchTxRequest, account: LocalBatchAccount, key: EoaSigningMaterial, names?: string[], gas?: GasEstimate[], lease?: PendingRequestEffectLease) => void;
  processAtomic7702: (bundleId: string, pending: PendingBatchTxRequest, account: LocalBatchAccount, key: EoaSigningMaterial, delegate: any, needsAuthorization: boolean, names?: string[], gas?: GasEstimate[], historyMeta?: undefined, lease?: PendingRequestEffectLease, review?: AtomicBatchReview) => void;
}

export async function confirmLocalBatchWithExecutors(
  executors: LocalBatchExecutors,
  bundleId: string,
  password: string,
  _tabId?: number,
  functionNames?: string[],
  precomputedGasEstimates?: import("../gasEstimation").GasEstimate[],
  forceInclusion?: boolean,
  feePaymentToken?: "native" | "token",
  feePaymentQuoteId?: string,
  reviewedDelegation?: DelegationReview,
): Promise<{ success: boolean; error?: string }> {
  if (processingBundleIds.has(bundleId)) return { success: false, error: "Bundle already being processed" };

  const pending = await getPendingBatchTxRequestById(bundleId);
  if (!pending) return { success: false, error: "Batch request not found" };
  if (pending.intakeStatus === "validating") {
    return { success: false, error: "Batch request is still being validated" };
  }
  if (pending.privacyRagequitMeta) {
    if (forceInclusion || feePaymentToken === "token") {
      return {
        success: false,
        error: "Privacy Pools public exits require normal network gas payment",
      };
    }
    try {
      const { authorizePrivacyRagequitBatchConfirmation } = await import(
        "../privacy/ragequit/submission"
      );
      await authorizePrivacyRagequitBatchConfirmation(pending);
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error && error.message === "auth-required"
          ? "Unlock with your main password or biometrics and try again"
          : "Privacy Pools public exit is no longer available",
      };
    }
  }

  processingBundleIds.add(bundleId);

  // SECURITY: resolve the pinned account; do NOT fall back to getActiveAccount().
  if (!pending.accountId) {
    processingBundleIds.delete(bundleId);
    return { success: false, error: "Pending request is no longer valid" };
  }
  const account = await getAccountById(pending.accountId);
  if (account?.compromised) { processingBundleIds.delete(bundleId); return { success: false, error: rescueOnly }; }
  if (!account) {
    processingBundleIds.delete(bundleId);
    return { success: false, error: "Account no longer exists" };
  }
  if (
    pending.accountAddress &&
    account.address.toLowerCase() !== pending.accountAddress.toLowerCase()
  ) {
    processingBundleIds.delete(bundleId);
    return { success: false, error: "Pending request is no longer valid" };
  }

  if (!isEoa7702ExecutionAccount(account) || !hasAccountTypeCapability(account.type, "erc5792Batch")) {
    processingBundleIds.delete(bundleId);
    return { success: false, error: "Account does not support local signing" };
  }

  if (pending.accountType && pending.accountType !== account.type) {
    processingBundleIds.delete(bundleId);
    return { success: false, error: "Pending request account changed" };
  }
  if (account.type === "gridplus" && forceInclusion) {
    processingBundleIds.delete(bundleId);
    return { success: false, error: "This execution mode is not supported for GridPlus" };
  }
  const guard = account.type === "gridplus" ? captureGridPlus7702Guard(account.id) : undefined;
  let privateKey: EoaSigningMaterial;
  try {
    if (account.type === "gridplus") privateKey = await resolveEoaExecutionSigner(account, password, bundleId);
    else {
      const key = await resolveLocalBatchPrivateKey(account.id, password);
      if (!key.ok) throw new Error(key.error);
      privateKey = key.privateKey;
    }
  } catch (error) {
    processingBundleIds.delete(bundleId);
    return { success: false, error: error instanceof Error ? error.message : "Wallet must be unlocked" };
  }

  const forceResolution = await resolveLocalBatchForceInclusion(
    pending.chainId,
    forceInclusion === true,
  );
  if (!forceResolution.ok) {
    processingBundleIds.delete(bundleId);
    return { success: false, error: forceResolution.error };
  }
  const forceInclusionProcessor = forceResolution.processor;
  let feePaymentQuote;
  if (feePaymentToken === "token") {
    try {
      const { consumeFeePaymentQuote, feePaymentBatchCalls } = await import(
        "../feePayment/quotes"
      );
      feePaymentQuote = consumeFeePaymentQuote({
        quoteId: feePaymentQuoteId ?? "",
        family: "batchTransaction",
        requestId: bundleId,
        account,
        calls: feePaymentBatchCalls(pending),
      });
    } catch (error) {
      processingBundleIds.delete(bundleId);
      return {
        success: false,
        error: error instanceof Error ? error.message : "Fee-token quote is invalid",
      };
    }
  }
  const resolve = async () => resolveActiveDelegate({
    accountId: account.id,
    accountAddress: account.address as `0x${string}`,
    chainId: pending.chainId,
    rpcUrl: (await getStoredResolvedChainById(pending.chainId))?.rpcUrl ?? "",
  });
  // A failed lookup must leave the request available for a fresh review.
  let review: AtomicBatchReview | undefined;
  let reviewedResolution: Awaited<ReturnType<typeof resolve>> | undefined;
  if (guard && pending.params.calls.length > 1 && !feePaymentQuote) {
    try {
      reviewedResolution = await resolve();
      guard();
      if (!matchesDelegationReview(reviewedDelegation, reviewedResolution)) {
        throw new Error("Smart account delegation changed. Review again.");
      }
      review = { onchainDelegate: reviewedResolution.onchainDelegate, assertCurrent: guard };
    } catch {
      processingBundleIds.delete(bundleId);
      return { success: false, error: "Smart account delegation changed or could not be verified. Reopen this request." };
    }
  }
  await removePendingBatchTxRequest(bundleId);

  const authorizeFinalEffect = async (): Promise<
    { authorized: true } | { authorized: false; error: string }
  > => {
    const authorization =
      await enforcePendingRequestAuthorizationAtConfirmation(
        "batchTransaction",
        pending,
      );
    if (!authorization.authorized) {
      processingBundleIds.delete(bundleId);
      return { authorized: false, error: authorization.error };
    }
    return { authorized: true };
  };

  if (feePaymentToken === "token") {
    const authorization = await authorizeFinalEffect();
    if (!authorization.authorized) {
      return { success: false, error: authorization.error };
    }
    const effectLease = beginPendingRequestEffectLease(
      "batchTransaction",
      bundleId,
    );
    if (!effectLease) {
      processingBundleIds.delete(bundleId);
      return { success: false, error: "Wallet reset is in progress" };
    }
    await updateBundleStatus(bundleId, { atomic: true });
    const { processUsdcBatchInBackground } = await import(
      "../feePayment/batchExecution"
    );
    void processUsdcBatchInBackground({
      bundleId,
      pending,
      signer: createEoaFeePaymentSigner(account, privateKey),
      functionNames,
      effectLease,
      quote: feePaymentQuote,
    });
    return { success: true };
  }

  if (forceInclusionProcessor) {
    if (typeof privateKey !== "string") throw new Error("Unsupported force-inclusion signer");
    const authorization = await authorizeFinalEffect();
    if (!authorization.authorized) {
      return { success: false, error: authorization.error };
    }
    const effectLease = beginPendingRequestEffectLease(
      "batchTransaction",
      bundleId,
    );
    if (!effectLease) {
      processingBundleIds.delete(bundleId);
      return { success: false, error: "Wallet reset is in progress" };
    }
    forceInclusionProcessor(
      bundleId,
      pending,
      account,
      privateKey,
      functionNames,
      precomputedGasEstimates,
      effectLease,
    );
    return { success: true };
  }

  // One call sends directly; multiple calls use an active/default ERC-7821
  // delegate atomically or fall back to sequential nonces. Commit `atomic`
  // when choosing the path so every later EIP-5792 status keeps that truth.
  const calls = pending.params.calls;
  if (calls.length === 1) {
    await updateBundleStatus(bundleId, { atomic: true });
    const authorization = await authorizeFinalEffect();
    if (!authorization.authorized) {
      return { success: false, error: authorization.error };
    }
    const effectLease = beginPendingRequestEffectLease(
      "batchTransaction",
      bundleId,
    );
    if (!effectLease) {
      processingBundleIds.delete(bundleId);
      return { success: false, error: "Wallet reset is in progress" };
    }
    executors.processSingle(
      bundleId,
      pending,
      account,
      privateKey,
      functionNames,
      precomputedGasEstimates,
      effectLease,
    );
    return { success: true };
  }

  const resolution = reviewedResolution ?? await resolve();
  if (resolution.delegate) {
    await updateBundleStatus(bundleId, { atomic: true });
    const authorization = await authorizeFinalEffect();
    if (!authorization.authorized) {
      return { success: false, error: authorization.error };
    }
    const effectLease = beginPendingRequestEffectLease(
      "batchTransaction",
      bundleId,
    );
    if (!effectLease) {
      processingBundleIds.delete(bundleId);
      return { success: false, error: "Wallet reset is in progress" };
    }
    executors.processAtomic7702(
      bundleId,
      pending,
      account,
      privateKey,
      resolution.delegate,
      resolution.needsAuthorization,
      functionNames,
      precomputedGasEstimates,
      undefined,
      effectLease,
      review,
    );
    return { success: true };
  }

  if (pending.privacyRagequitMeta) {
    await handleBatchFailure(
      bundleId,
      pending,
      "Atomic execution is no longer available for this account",
    );
    processingBundleIds.delete(bundleId);
    return { success: false, error: "Atomic execution is no longer available for this account" };
  }

  // Process in background (non-atomic: sequential nonces, individual
  // broadcasts). `atomic` stays at its initial `false` — that's the
  // correct EIP-5792 value here.
  const authorization = await authorizeFinalEffect();
  if (!authorization.authorized) {
    return { success: false, error: authorization.error };
  }
  const effectLease = beginPendingRequestEffectLease(
    "batchTransaction",
    bundleId,
  );
  if (!effectLease) {
    processingBundleIds.delete(bundleId);
    return { success: false, error: "Wallet reset is in progress" };
  }
  executors.processNonAtomic(
    bundleId,
    pending,
    account,
    privateKey,
    functionNames,
    precomputedGasEstimates,
    effectLease,
  );

  return { success: true };
}
