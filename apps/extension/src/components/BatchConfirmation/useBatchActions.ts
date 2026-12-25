import type { Submission } from "@/app/submittedTransaction";
import { awaitingBatchSubmission, awaitingDeviceBatch } from "@/app/hooks/useResolvedTransactionNavigation";
import { useState } from "react";
import type { GasEstimate } from "@/chrome/gasEstimation";
import type { PendingBatchTxRequest } from "@/chrome/erc5792Types";
import type { ConfirmationState } from "./types";
import { playInteractionSound } from "@/sounds/soundManager";

interface UseBatchActionsOptions {
  gasTank?: import("@/constants/gasTank").TankPayment;
  batchRequest: PendingBatchTxRequest;
  reviewedDelegation?: import("@/chrome/delegation/review").DelegationReview;
  accountType?: "bankr" | "privateKey" | "seedPhrase" | "ledger" | "keycardShell" | "trezor" | "gridplus" | "impersonator";
  isInSidePanel: boolean;
  isLocalSigningAccount: boolean;
  cachedGasEstimates: GasEstimate[] | null;
  decodedFunctionNames: Record<number, string>;
  forceInclusion: boolean;
  feePaymentToken: "native" | `0x${string}`;
  feePaymentQuoteId: string | null;
  customConfirmHandler?: (
    gasEstimates?: GasEstimate[] | null,
    feePaymentToken?: "native" | "token",
    feePaymentQuoteId?: string,
    tankPayment?: import("@/constants/gasTank").TankPayment,
  ) => Submission;
  customRejectHandler?: () => Promise<void>;
  onConfirmed: (submission?: Submission) => void;
  onRejected: () => void;
  onBeforeReject?: () => void;
  onAddedToBatch?: () => void;
  onSplitModalClose: () => void;
}

export function useBatchActions({
  gasTank, batchRequest,
  reviewedDelegation,
  accountType,
  isInSidePanel,
  isLocalSigningAccount,
  cachedGasEstimates,
  decodedFunctionNames,
  forceInclusion,
  feePaymentToken,
  feePaymentQuoteId,
  customConfirmHandler,
  customRejectHandler,
  onConfirmed,
  onRejected,
  onBeforeReject,
  onAddedToBatch,
  onSplitModalClose,
}: UseBatchActionsOptions) {
  const [state, setState] = useState<ConfirmationState>("ready");
  const [error, setError] = useState("");
  const [isRejecting, setIsRejecting] = useState(false);
  const [isAddingToBatch, setIsAddingToBatch] = useState(false);
  const [splitting, setSplitting] = useState(false);

  const handleConfirmSplit = async () => {
    if (splitting) return;
    void playInteractionSound("transactionConfirm");
    setSplitting(true);
    try {
      const result = await new Promise<{ success: boolean; error?: string }>(
        (resolve) => {
          chrome.runtime.sendMessage(
            { type: "splitBatchIntoIndividualTxs", bundleId: batchRequest.id },
            (response) => resolve(response),
          );
        },
      );
      if (!result?.success) {
        setError(result?.error || "Failed to split batch");
        setState("error");
      }
      onSplitModalClose();
    } finally {
      setSplitting(false);
    }
  };

  const handleConfirm = async () => {
    void playInteractionSound("transactionConfirm");
    setState("submitting");
    setError("");

    if (customConfirmHandler) {
      const submission = customConfirmHandler(
        cachedGasEstimates,
        feePaymentToken === "native" ? "native" : "token",
        feePaymentQuoteId ?? undefined,
        gasTank,
      );
      // Cross-dapp submission already runs in the worker. Device signing and
      // popup success animations still need to keep this review mounted.
      if (isInSidePanel && accountType !== "gridplus") {
        onConfirmed(submission);
        return;
      }
      if (isInSidePanel) awaitingDeviceBatch.set(batchRequest.id, submission);
      const result = await submission.finally(() => awaitingDeviceBatch.delete(batchRequest.id));
      if (result.success) {
        if (isInSidePanel) {
          onConfirmed(submission);
        } else {
          setState("sent");
          setTimeout(() => window.close(), 1000);
        }
      } else {
        setError(result.error || "Failed to submit batch transaction");
        setState("error");
      }
      return;
    }

    const functionNames = batchRequest.params.calls
      .map((_, index) => decodedFunctionNames[index] || undefined)
      .filter(Boolean) as string[];
    const messageType = isLocalSigningAccount
      ? "confirmBatchTransactionAsyncPK"
      : "confirmBatchTransactionAsync";

    if (isInSidePanel) awaitingBatchSubmission.add(batchRequest.id);
    chrome.runtime.sendMessage(
      {
        type: messageType,
        ...gasTank,
        bundleId: batchRequest.id,
        ...(reviewedDelegation ? { reviewedDelegation } : {}),
        password: "",
        functionNames: functionNames.length > 0 ? functionNames : undefined,
        ...(isLocalSigningAccount && cachedGasEstimates
          ? { gasEstimates: cachedGasEstimates }
          : {}),
        ...(forceInclusion ? { forceInclusion: true } : {}),
        feePaymentToken: feePaymentToken === "native" ? "native" : "token",
        ...(feePaymentQuoteId ? { feePaymentQuoteId } : {}),
      },
      (result: { success: boolean; error?: string } | undefined) => {
        awaitingBatchSubmission.delete(batchRequest.id);
        const transportError = chrome.runtime.lastError?.message;
        if (!transportError && result?.success) {
          if (forceInclusion && accountType === "bankr") {
            setState("forceInclusion");
          } else if (isInSidePanel) {
            onConfirmed();
          } else {
            setState("sent");
            setTimeout(() => window.close(), 1000);
          }
        } else {
          setError(transportError || result?.error || "Failed to submit batch transaction");
          setState("error");
        }
      },
    );
  };

  const handleDisable7702 = async () => {
    if (isRejecting || state === "submitting" || splitting || isAddingToBatch) return;
    setIsRejecting(true);
    try {
      const result = await chrome.runtime.sendMessage({ type: "gridPlusSet7702Enabled", accountId: batchRequest.accountId, enabled: false, bundleId: batchRequest.id });
      if (!result?.success) throw new Error(result?.error || "Could not disable EIP-7702.");
      onBeforeReject?.();
      onRejected();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not disable EIP-7702.");
      setState("error");
      setIsRejecting(false);
    }
  };

  const handleReject = () => {
    if (isRejecting) return;
    setIsRejecting(true);
    onBeforeReject?.();
    if (customRejectHandler) {
      customRejectHandler().then(onRejected);
      return;
    }
    chrome.runtime.sendMessage(
      { type: "rejectBatchTransaction", bundleId: batchRequest.id },
      onRejected,
    );
  };

  const handleAddBundleToBatch = () => {
    if (isAddingToBatch) return;
    setIsAddingToBatch(true);
    chrome.runtime.sendMessage(
      { type: "addCallsToCrossDappBatch", bundleId: batchRequest.id },
      (result: { success: boolean; error?: string } | undefined) => {
        if (!result?.success) {
          setIsAddingToBatch(false);
          setError(result?.error || "Failed to add to batch");
          setState("error");
          return;
        }
        if (onAddedToBatch) onAddedToBatch();
        else setIsAddingToBatch(false);
      },
    );
  };

  return {
    setSponsorBusy(busy: boolean) {
      if (busy) awaitingBatchSubmission.add(batchRequest.id);
      else awaitingBatchSubmission.delete(batchRequest.id);
    },
    state,
    setState,
    error,
    isRejecting,
    isAddingToBatch,
    splitting,
    handleConfirm,
    handleReject,
    handleDisable7702,
    handleConfirmSplit,
    handleAddBundleToBatch,
  };
}

export type BatchActions = ReturnType<typeof useBatchActions>;
