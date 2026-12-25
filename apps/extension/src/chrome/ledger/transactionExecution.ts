import { tankError } from "../gasTank/errors";
import { prepareDelegationTransaction } from "../eoaExecution/delegation";
import { resolveEoaExecutionSigner } from "../eoaExecution/signer";
import { captureEip7702DelegationAuthorization, assertDelegatedAuthorityMasterAuthorization } from "../delegatedAuthorityPolicy";
import { cancelGridPlusOperation, ensureGridPlusSigningSession } from "../gridplus/client";
import { getStoredResolvedChainById } from "@/lib/chains";
import { getAccountById } from "../accountStorage";
import { attachClearSignedMetaToHistory } from "../clearSignedMetaSnapshot";
import {
  getNextNonce,
  reserveNonce,
  resetNonce,
} from "../forceInclusion/nonceManager";
import {
  applyReceiptToHistory,
  startReceiptPolling,
} from "../forceInclusion/receiptPoller";
import {
  beginPendingRequestEffectLease,
  guardPendingRequestEffectLease,
  type PendingRequestEffectLease,
} from "../requests/pendingRequestResolution";
import { capturePendingRequestAuthorizationCommitSnapshot, enforcePendingRequestAuthorizationAtConfirmation } from "../requests/pendingRequestLifecycle";
import {
  getPendingTxRequestById,
  removePendingTxRequest,
  type PendingTxRequest,
} from "../requests/pendingTxStorage";
import { addTxToHistory, updateTxInHistory } from "../txHistoryStorage";
import type { KeycardShellAccount, LedgerAccount, TrezorAccount, GridPlusAccount } from "../types";
import { lookupFunctionName } from "../transactions/displayMetadata";
import { handleTransactionFailure } from "../transactions/failure";
import {
  authorizePrivacyConfirmation,
} from "../transactions/privacyConfirmation";
import {
  beginPrivacyShieldSubmission,
  recordPrivacyShieldSubmitted,
} from "../privacy/operations/lifecycle";
import type { PrivacyShieldConfirmationAuthorization } from "../privacy/operations/submission";
import {
  beginPrivacyRagequitSubmission,
  recordPrivacyRagequitSubmitted,
} from "../privacy/ragequit/lifecycle";
import type { PrivacyRagequitAuthorization } from "../privacy/ragequit/submission";
import {
  beginPrivacyDirectUnshieldSubmission,
  recordPrivacyDirectUnshieldSubmitted,
} from "../privacy/withdrawals/lifecycle";
import type { PrivacyDirectUnshieldAuthorization } from "../privacy/withdrawals/directConfirmation";
import {
  activeAbortControllers,
  processingTxIds,
  resolvePinnedAccount,
  writeResultToStorage,
} from "../transactions/runtime";
import type { GasOverrides } from "../transactions/localExecution";
import { cancelShell } from "../keycardShell/exchange";
import { cancelLedgerOperation } from "./offscreenBridge";
import { ensureLedgerSigningSession } from "./session";
import { signAndBroadcastLedgerTransaction } from "./signing";
import { cancelTrezorOperation } from "../trezor/offscreenBridge";
import { createTrezorOperationId } from "../trezor/operationId";
import { ensureTrezorSigningSession } from "../trezor/session";
import { signAndBroadcastTrezorTransaction } from "../trezor/signing";
import { validateTransactionNonceSelection } from "../transactions/noncePolicy";
import { replacementGasSelectionError } from "@/lib/transactionReplacement";

type ConfirmationResult = { success: boolean; error?: string };
type HardwareProvider = "ledger" | "keycardShell" | "trezor" | "gridplus";

/** Confirms one pinned Ledger transaction and starts device execution. */
export async function handleConfirmTransactionAsyncLedger(
  txId: string,
  password: string,
  _tabId?: number,
  functionName?: string,
  gasOverrides?: GasOverrides,
  forceInclusion?: boolean,
  nonce?: unknown,
  feePaymentToken?: "native" | "token",
  feePaymentQuoteId?: string,
  gasTankQuoteId?: string,
): Promise<ConfirmationResult> {
  return handleConfirmHardwareTransaction(
    "ledger",
    txId,
    password,
    _tabId,
    functionName,
    gasOverrides,
    forceInclusion,
    nonce,
    feePaymentToken,
    feePaymentQuoteId,
    gasTankQuoteId,
  );
}

/** Confirms one pinned Trezor transaction through the shared hardware lifecycle. */
export async function handleConfirmTransactionAsyncTrezor(
  txId: string,
  password: string,
  _tabId?: number,
  functionName?: string,
  gasOverrides?: GasOverrides,
  forceInclusion?: boolean,
  nonce?: unknown,
  feePaymentToken?: "native" | "token",
  feePaymentQuoteId?: string,
  gasTankQuoteId?: string,
): Promise<ConfirmationResult> {
  return handleConfirmHardwareTransaction(
    "trezor",
    txId,
    password,
    _tabId,
    functionName,
    gasOverrides,
    forceInclusion,
    nonce,
    feePaymentToken,
    feePaymentQuoteId,
    gasTankQuoteId,
  );
}

export async function handleConfirmTransactionAsyncGridPlus(
  txId: string,
  password: string,
  _tabId?: number,
  functionName?: string,
  gasOverrides?: GasOverrides,
  forceInclusion?: boolean,
  nonce?: unknown,
  feePaymentToken?: "native" | "token",
  feePaymentQuoteId?: string,
  gasTankQuoteId?: string,
): Promise<ConfirmationResult> {
  return handleConfirmHardwareTransaction(
    "gridplus",
    txId,
    password,
    _tabId,
    functionName,
    gasOverrides,
    forceInclusion,
    nonce,
    feePaymentToken,
    feePaymentQuoteId,
    gasTankQuoteId,
  );
}

export const handleConfirmTransactionAsyncKeycardShell = (...args: Parameters<typeof handleConfirmTransactionAsyncLedger>) =>
  handleConfirmHardwareTransaction("keycardShell", ...args);

async function handleConfirmHardwareTransaction(
  provider: HardwareProvider,
  txId: string,
  password: string,
  _tabId?: number,
  functionName?: string,
  gasOverrides?: GasOverrides,
  forceInclusion?: boolean,
  nonce?: unknown,
  feePaymentToken?: "native" | "token",
  feePaymentQuoteId?: string,
  gasTankQuoteId?: string,
): Promise<ConfirmationResult> {
  if (processingTxIds.has(txId)) {
    return { success: false, error: "Transaction already being processed" };
  }
  const pending = await getPendingTxRequestById(txId);
  if (!pending) return { success: false, error: "Transaction request not found" };
  processingTxIds.add(txId);

  const fail = (error: string): ConfirmationResult => {
    processingTxIds.delete(txId);
    return { success: false, error };
  };
  const pinned = await resolvePinnedAccount(pending);
  if (!pinned.ok) return fail(pinned.error);
  if (pinned.account.type !== provider) {
    return fail(
      provider === "keycardShell" ? "Account does not support Keycard Shell signing" : provider === "ledger"
        ? "Account does not support Ledger signing"
        : "Account does not support Trezor signing",
    );
  }
  if (forceInclusion) {
    if (feePaymentToken === "token") return fail("Force inclusion requires native gas payment");
    const { isForceInclusionSupportedForAccount } = await import("@/constants/chainRegistry");
    if (!isForceInclusionSupportedForAccount(pending.tx.chainId, pinned.account.type)) {
      return fail("Chain does not support force inclusion for this account");
    }
    if (pending.delegation7702Meta || pending.replacement || pending.privacyShieldMeta || pending.privacyRagequitMeta || pending.privacyUnshieldMeta) {
      return fail("Force inclusion is unavailable for this transaction");
    }
  }
  if (pending.delegation7702Meta && provider !== "gridplus") {
    return fail(
      provider === "keycardShell" ? "Keycard Shell does not support EIP-7702" : provider === "ledger"
        ? "EIP-7702 delegation is not supported for Ledger accounts"
        : "EIP-7702 delegation is not supported for Trezor accounts",
    );
  }
  if (
    pending.tx.from?.toLowerCase() !== pinned.account.address.toLowerCase()
  ) {
    return fail("Transaction 'from' does not match active account");
  }
  const nonceSelection = validateTransactionNonceSelection(
    nonce,
    forceInclusion ? "forceInclusion" : "native",
    pending.replacement?.nonce,
  );
  if (!nonceSelection.ok) return fail(nonceSelection.error);
  const replacementGasError = replacementGasSelectionError(
    pending.replacement,
    gasOverrides,
  );
  if (replacementGasError) return fail(replacementGasError);

  if (gasTankQuoteId !== undefined && (typeof gasTankQuoteId !== "string" || !gasOverrides ||
      feePaymentToken !== "native" || feePaymentQuoteId || forceInclusion)) return fail("Conflicting gas payment");
  let feePaymentQuote;
  if (feePaymentToken === "token") {
    if (provider !== "gridplus" || forceInclusion || nonce !== undefined || pending.replacement || pending.delegation7702Meta || pending.privacyShieldMeta || pending.privacyRagequitMeta || pending.privacyUnshieldMeta) return fail("Token gas payment is unavailable for this transaction");
    try {
      const { consumeFeePaymentQuote, feePaymentSingleCalls } = await import("../feePayment/quotes");
      feePaymentQuote = consumeFeePaymentQuote({ quoteId: feePaymentQuoteId ?? "", family: "transaction", requestId: txId, account: pinned.account, calls: feePaymentSingleCalls(pending) });
    } catch (error) { return fail(error instanceof Error ? error.message : "Invalid fee-token quote"); }
  }
  const privacyAuthorization = await authorizePrivacyConfirmation(pending);
  if (!privacyAuthorization.ok) return fail(privacyAuthorization.error);

  try {
    if (provider === "ledger" || provider === "keycardShell") {
      await ensureLedgerSigningSession(password);
    } else if (provider === "gridplus") {
      await ensureGridPlusSigningSession(password);
    } else {
      await ensureTrezorSigningSession(password);
    }
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Wallet must be unlocked");
  }

  let delegatedAuthorityEpoch: string | undefined;
  try {
    if (pending.delegation7702Meta) delegatedAuthorityEpoch = await captureEip7702DelegationAuthorization(pending.delegation7702Meta);
  } catch (error) { return fail(error instanceof Error ? error.message : "Master unlock required"); }

  const authorization = await enforcePendingRequestAuthorizationAtConfirmation(
    "transaction",
    pending,
  );
  if (!authorization.authorized) return fail(authorization.error);
  if (gasTankQuoteId !== undefined) {
    try {
      const { acceptRefill } = await import("../gasTank/refillJob");
      return await acceptRefill(gasTankQuoteId,pending,gasOverrides!,nonceSelection.nonce,functionName);
    } catch (error) {
      return fail(tankError(error,"Couldn’t confirm the refill. Check your device and refresh the quote."));
    }
  }
  const effectLease = beginPendingRequestEffectLease("transaction", txId);
  if (!effectLease) return fail("Wallet reset is in progress");

  if (forceInclusion) {
    const { processHardwareForceInclusion } = await import("./forceInclusion");
    return processHardwareForceInclusion({ txId, pending, account: pinned.account, gasOverrides, effectLease });
  }

  if (feePaymentQuote && pinned.account.type === "gridplus") {
    try {
      const { resolveGridPlusFeePaymentSigner } = await import("../feePayment/signing");
      const signer = await resolveGridPlusFeePaymentSigner(pinned.account, password, txId);
      await removePendingTxRequest(txId);
      const { processUsdcTransactionInBackground } = await import("../feePayment/execution");
      void processUsdcTransactionInBackground({ txId, pending, signer, functionName, effectLease, quote: feePaymentQuote });
      return { success: true };
    } catch (error) { effectLease.release(); return fail(error instanceof Error ? error.message : "Token gas payment failed"); }
  }
  return processLedgerTransaction({
    provider,
    txId,
    pending,
    account: pinned.account,
    functionName,
    gasOverrides,
    nonce: nonceSelection.nonce,
    effectLease,
    delegatedAuthorityEpoch,
    privacyShieldAuthorization: privacyAuthorization.shield,
    privacyRagequitAuthorization: privacyAuthorization.ragequit,
    privacyDirectUnshieldAuthorization: privacyAuthorization.directUnshield,
  });
}

async function processLedgerTransaction(input: {
  provider: HardwareProvider;
  delegatedAuthorityEpoch?: string;
  txId: string;
  pending: PendingTxRequest;
  account: KeycardShellAccount | LedgerAccount | TrezorAccount | GridPlusAccount;
  functionName?: string;
  gasOverrides?: GasOverrides;
  nonce?: number;
  effectLease: PendingRequestEffectLease;
  privacyShieldAuthorization: PrivacyShieldConfirmationAuthorization | null;
  privacyRagequitAuthorization: PrivacyRagequitAuthorization | null;
  privacyDirectUnshieldAuthorization: PrivacyDirectUnshieldAuthorization | null;
}): Promise<ConfirmationResult> {
  const {
    txId,
    provider,
    pending,
    account,
    functionName,
    gasOverrides,
    nonce: nonceOverride,
    effectLease,
    privacyShieldAuthorization,
    privacyRagequitAuthorization,
    privacyDirectUnshieldAuthorization,
  } = input;
  const hardwareOperationId =
    provider === "keycardShell" ? crypto.randomUUID() : provider !== "ledger" ? createTrezorOperationId() : txId;
  const abortController = new AbortController();
  activeAbortControllers.set(txId, abortController);
  abortController.signal.addEventListener(
    "abort",
    () =>
      void (
        provider === "ledger"
          ? cancelLedgerOperation(txId)
          : provider === "keycardShell" ? cancelShell(hardwareOperationId) : provider === "gridplus" ? cancelGridPlusOperation(hardwareOperationId) : cancelTrezorOperation(hardwareOperationId)
      ).catch(() => undefined),
    { once: true },
  );
  const effectGuard = guardPendingRequestEffectLease(effectLease);
  let requestCommitted = false;
  let publishedTxHash: string | null = null;

  try {
    const txForHistory = gasOverrides
      ? {
          ...pending.tx,
          gas: gasOverrides.gasLimit,
          maxFeePerGas: gasOverrides.maxFeePerGas,
          maxPriorityFeePerGas: gasOverrides.maxPriorityFeePerGas,
          gasPrice: undefined,
          ...(nonceOverride !== undefined ? { nonce: nonceOverride } : {}),
        }
      : {
          ...pending.tx,
          ...(nonceOverride !== undefined ? { nonce: nonceOverride } : {}),
        };
    const resolvedChain = await getStoredResolvedChainById(pending.tx.chainId);
    const nonce =
      nonceOverride === undefined
        ? await getNextNonce(account.address, pending.tx.chainId)
        : reserveNonce(account.address, pending.tx.chainId, nonceOverride);
    let result;
    try {
      if (input.delegatedAuthorityEpoch) assertDelegatedAuthorityMasterAuthorization(input.delegatedAuthorityEpoch);
      const eoaSigner = account.type === "gridplus" ? await resolveEoaExecutionSigner(account, "", hardwareOperationId) : undefined;
      const preparedTx = eoaSigner
        ? await prepareDelegationTransaction(eoaSigner,
            { ...txForHistory, data: pending.tx.data ?? "0x", value: pending.tx.value ?? "0x0", nonce }, pending.delegation7702Meta, resolvedChain?.rpcUrl)
        : { ...pending.tx, data: pending.tx.data ?? "0x", value: pending.tx.value ?? "0x0", nonce };
      let gridPlusCommit: (() => void) | undefined;
      const signerInput = {
        opId: hardwareOperationId,
        account,
        tx: preparedTx,
        gasOverrides: pending.delegation7702Meta ? undefined : gasOverrides,
        beforeBroadcast: async () => {
          const source = account.type === "gridplus" || account.type === "keycardShell" ? await capturePendingRequestAuthorizationCommitSnapshot(pending) : undefined;
          const latest = await getAccountById(account.id);
          if (
            !latest ||
            latest.type !== account.type ||
            latest.address.toLowerCase() !== account.address.toLowerCase() ||
            latest.deviceId !== account.deviceId ||
            (account.type === "gridplus" && (latest.type !== "gridplus" || latest.walletUid !== account.walletUid)) ||
            latest.hdPath !== account.hdPath
          ) {
            throw new Error("Pending request account is no longer available");
          }
          const finalAuthorization =
            await enforcePendingRequestAuthorizationAtConfirmation(
              "transaction",
              pending,
            );
          if (!finalAuthorization.authorized) {
            throw new Error(finalAuthorization.error);
          }

          // Keep the confirmation screen and request editor mounted while the
          // device is waiting. The hardware signature has been recovered at this
          // point, so the request can now cross its terminal boundary before
          // the raw transaction is broadcast.
          await removePendingTxRequest(txId);
          requestCommitted = true;
          await addTxToHistory({
            id: txId,
            status: "processing",
            tx: { ...txForHistory, nonce },
            origin: pending.origin,
            favicon: pending.favicon,
            chainName: pending.chainName,
            chainId: pending.tx.chainId,
            createdAt: pending.timestamp,
            accountType: account.type,
            functionName,
            parentBundleId: pending.parentBundleId,
            bundleIndex: pending.bundleIndex,
            replacement: pending.replacement,
            accountId: pending.accountId,
            erc7715PermissionRevokeMeta: pending.erc7715PermissionRevokeMeta,
            privacyRagequitMeta: pending.privacyRagequitMeta
              ? { version: 1 }
              : undefined,
            privacyUnshieldMeta: pending.privacyUnshieldMeta
              ? { version: 1 }
              : undefined,
          });
          if (!functionName && pending.tx.data && pending.tx.data !== "0x") {
            void lookupFunctionName(pending.tx.data).then((name) => {
              if (name) void updateTxInHistory(txId, { functionName: name });
            });
          }
          void attachClearSignedMetaToHistory(
            txId,
            { ...pending.tx, to: pending.tx.to ?? undefined },
            pending.tx.chainId,
          );
          await beginPrivacyShieldSubmission(
            pending,
            privacyShieldAuthorization,
          );
          await beginPrivacyRagequitSubmission(
            pending,
            privacyRagequitAuthorization,
          );
          await beginPrivacyDirectUnshieldSubmission(
            pending,
            privacyDirectUnshieldAuthorization,
          );
          const commit = () => {
            if (account.type === "keycardShell" && abortController.signal.aborted) throw new Error("Keycard Shell signing cancelled.");
            if (source && !source.isCurrent()) throw new Error("Request source authorization changed during signing");
            if (input.delegatedAuthorityEpoch) assertDelegatedAuthorityMasterAuthorization(input.delegatedAuthorityEpoch);
            effectGuard.beginEffect();
          };
          if (account.type === "gridplus") gridPlusCommit = commit;
          else commit();
        },
      };
      if (account.type === "ledger" || account.type === "keycardShell") {
        result = await signAndBroadcastLedgerTransaction({
          ...signerInput,
          account,
        });
      } else if (account.type === "gridplus") {
        result = await eoaSigner!.signAndBroadcast(preparedTx, resolvedChain?.rpcUrl, undefined, async () => { await signerInput.beforeBroadcast(); return gridPlusCommit; });
      } else {
        result = await signAndBroadcastTrezorTransaction({
          ...signerInput,
          account,
        });
      }
      effectGuard.settleEffect();
    } catch (error) {
      // Device/preparation failures occur before raw RPC broadcast. The shared
      // broadcaster converts post-send transport ambiguity into a tracked hash.
      effectGuard.settleEffect();
      throw error;
    }

    publishedTxHash = result.txHash;
    if (result.txHash) {
      await recordPrivacyShieldSubmitted(pending, result.txHash).catch((error) =>
        console.warn("[privacy-shield] failed to persist submitted hash", error),
      );
      await recordPrivacyRagequitSubmitted(pending, result.txHash).catch((error) =>
        console.warn("[privacy-ragequit] failed to persist submitted hash", error),
      );
      await recordPrivacyDirectUnshieldSubmitted(pending, result.txHash).catch((error) =>
        console.warn("[privacy-unshield] failed to persist submitted hash", error),
      );
    }
    if (result.txHash && result.receipt) {
      if (pending.replacement) {
        await updateTxInHistory(
          pending.replacement.originalTxId,
          { replacedByTxId: txId },
        ).catch(() => undefined);
      }
      await applyReceiptToHistory(
        txId,
        result.txHash,
        pending.tx.chainId,
        result.receipt,
        { rpcUrl: resolvedChain?.rpcUrl, signedGasLimit: result.signedGasLimit },
      );
    } else {
      if (pending.replacement && result.txHash) {
        await updateTxInHistory(
          pending.replacement.originalTxId,
          { replacedByTxId: txId },
        ).catch(() => undefined);
      }
      await updateTxInHistory(txId, {
        status: "pending",
        txHash: result.txHash,
        broadcastUncertain: result.broadcastUncertain === true,
      });
      if (result.txHash) {
        startReceiptPolling(txId, result.txHash, pending.tx.chainId);
      }
    }
    await writeResultToStorage(`txResult:${txId}`, {
      success: true,
      txHash: result.txHash,
    });
    return { success: true };
  } catch (error) {
    const errorMessage =
      error instanceof Error
        ? error.message
        : `${provider === "keycardShell" ? "Keycard Shell" : provider === "ledger" ? "Ledger" : "Trezor"} transaction failed`;
    if (publishedTxHash) {
      console.error(
        `[${provider}-transaction] Post-broadcast history update failed`,
        error,
      );
      await writeResultToStorage(`txResult:${txId}`, {
        success: true,
        txHash: publishedTxHash,
      });
      return { success: true };
    }
    resetNonce(account.address, pending.tx.chainId);
    if (requestCommitted) {
      await handleTransactionFailure(txId, pending, errorMessage);
    }
    return { success: false, error: errorMessage };
  } finally {
    effectGuard.releaseIfSafe();
    activeAbortControllers.delete(txId);
    processingTxIds.delete(txId);
  }
}
