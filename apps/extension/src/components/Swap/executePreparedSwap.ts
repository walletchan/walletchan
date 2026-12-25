import type { GasEstimate } from "@/chrome/gasEstimation";
import type { useThemedToast } from "@/hooks/useThemedToast";
import type { PreparedSwapTxEntry } from "./swapViewTypes";
import type {
  PreparedAccountLock,
  PreparedDelegation,
} from "./swapViewTypes";

interface ExecutePreparedSwapOptions {
  gasTankQuoteId?: string;
  purpose?: "swap" | "staking";
  transactions: PreparedSwapTxEntry[];
  batchTx: { to: string; data: string; value: string } | null;
  delegation: PreparedDelegation | null;
  accountLock: PreparedAccountLock | null;
  gasEstimates: GasEstimate[] | null;
  feePaymentRequestId: string;
  noteRequestId?: string;
  feePaymentToken: "native" | "token";
  feePaymentQuoteId: string | null;
  chainId: number;
  chainName: string;
  toast: ReturnType<typeof useThemedToast>;
}

export async function submitPreparedCalls({
  gasTankQuoteId, purpose,
  transactions,
  batchTx,
  delegation,
  accountLock,
  gasEstimates,
  feePaymentRequestId,
  noteRequestId,
  feePaymentToken,
  feePaymentQuoteId,
  chainId,
  chainName,
}: Omit<ExecutePreparedSwapOptions, "toast">) {
  let result: { success: boolean; txIds?: string[]; error?: string };
  if (gasTankQuoteId !== undefined) {
    if (purpose === "staking" || feePaymentToken !== "native" || feePaymentQuoteId || !accountLock ||
        !!batchTx !== !!delegation) throw Error("Review the swap again");
    return await chrome.runtime.sendMessage({
      noteRequestId, type:"executeSwapWithGasTank", requestId:feePaymentRequestId, gasTankQuoteId, gasEstimates,
      group:{kind:"swap",entries:transactions,accountId:accountLock.accountId,from:accountLock.fromAddress,
        chainId,delegation:delegation ?? undefined,sequential:!batchTx && transactions.length > 1},
    }) as typeof result;
  }
  if (feePaymentToken === "token") {
    result = await new Promise((resolve) => {
      chrome.runtime.sendMessage(
        {
          noteRequestId, type: "executeSwapWithFeeToken",
          requestId: feePaymentRequestId,
          quoteId: feePaymentQuoteId,
          originalTransactions: transactions,
          chainId,
          chainName,
          accountId: accountLock?.accountId,
          fromAddress: accountLock?.fromAddress,
        },
        resolve,
      );
    });
  } else if (batchTx && delegation) {
    const gasOverrides =
      gasEstimates && gasEstimates.length > 0
        ? {
            gasLimit: String(
              gasEstimates.reduce(
                (total, estimate) =>
                  total + (Number(estimate?.gasLimit) || 0),
                0,
              ),
            ),
            maxFeePerGas: gasEstimates[0].maxFeePerGas,
            maxPriorityFeePerGas:
              gasEstimates[0].maxPriorityFeePerGas,
          }
        : undefined;
    result = await new Promise((resolve) => {
      chrome.runtime.sendMessage(
        {
          noteRequestId,
          type: purpose === "staking" ? "executeStakingAtomicPK" : "executeSwapAtomicPK",
          reviewedDelegation: delegation,
          originalTransactions: transactions,
          chainId,
          chainName,
          accountId: accountLock?.accountId,
          fromAddress: accountLock?.fromAddress,
          gasOverrides,
        },
        resolve,
      );
    });
  } else if (batchTx) {
    result = await new Promise((resolve) => {
      chrome.runtime.sendMessage(
        {
          noteRequestId,
          type: purpose === "staking" ? "executeStakingBatch" : "executeSwapBatch",
          batchTx,
          originalTransactions: transactions,
          chainId,
          chainName,
          accountId: accountLock?.accountId,
          fromAddress: accountLock?.fromAddress,
        },
        resolve,
      );
    });
  } else {
    result = await new Promise((resolve) => {
      chrome.runtime.sendMessage(
        {
          noteRequestId,
          type: purpose === "staking" ? "executeStakingDirect" : "executeSwapDirect",
          transactions,
          chainName,
          accountId: accountLock?.accountId,
          fromAddress: accountLock?.fromAddress,
          gasEstimates: gasEstimates
            ? gasEstimates.map((estimate) => ({
                gasLimit: estimate.gasLimit,
                maxFeePerGas: estimate.maxFeePerGas,
                maxPriorityFeePerGas:
                  estimate.maxPriorityFeePerGas,
              }))
            : undefined,
        },
        resolve,
      );
    });
  }

  return result;
}

// Sequential submissions list prerequisite approvals first and the user action last.
// A partial failure may also include skipped IDs, so avoid guessing which step was sent.
export function submittedActionId(result: { success: boolean; txIds?: string[]; error?: string }) {
  if (!result.success || (result.error && result.txIds?.length !== 1)) return undefined;
  return result.txIds?.at(-1);
}

export async function executePreparedSwap(options: ExecutePreparedSwapOptions): Promise<{ txId?: string } | false> {
  const { toast } = options;
  try {
    const result = await submitPreparedCalls(options);
    if (result.success) {
      if (result.error) toast({ title: "Check transaction status", description: result.error,
        status: "warning", duration: 6000 });
      return { txId: submittedActionId(result) };
    }
    toast({
      title: "Swap failed",
      description: result.error || "Could not execute swap",
      status: "error",
      duration: 3000,
    });
    return false;
  } catch (error) {
    toast({
      title: "Error",
      description: error instanceof Error ? error.message : "Swap failed",
      status: "error",
      duration: 3000,
    });
    return false;
  }
}
