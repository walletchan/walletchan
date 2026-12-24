import type { GasEstimate } from "@/chrome/gasEstimation";
import type { useThemedToast } from "@/hooks/useThemedToast";
import type { PreparedSwapTxEntry } from "./swapViewTypes";
import type {
  PreparedAccountLock,
  PreparedDelegation,
} from "./swapViewTypes";

interface ExecutePreparedSwapOptions {
  purpose?: "swap" | "staking";
  transactions: PreparedSwapTxEntry[];
  batchTx: { to: string; data: string; value: string } | null;
  delegation: PreparedDelegation | null;
  accountLock: PreparedAccountLock | null;
  gasEstimates: GasEstimate[] | null;
  feePaymentRequestId: string;
  feePaymentToken: "native" | "token";
  feePaymentQuoteId: string | null;
  chainId: number;
  chainName: string;
  toast: ReturnType<typeof useThemedToast>;
}

export async function submitPreparedCalls({
  purpose,
  transactions,
  batchTx,
  delegation,
  accountLock,
  gasEstimates,
  feePaymentRequestId,
  feePaymentToken,
  feePaymentQuoteId,
  chainId,
  chainName,
}: Omit<ExecutePreparedSwapOptions, "toast">) {
  let result: { success: boolean; txIds?: string[]; error?: string };
  if (feePaymentToken === "token") {
    result = await new Promise((resolve) => {
      chrome.runtime.sendMessage(
        {
          type: "executeSwapWithFeeToken",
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

export async function executePreparedSwap(options: ExecutePreparedSwapOptions): Promise<boolean> {
  const { toast } = options;
  try {
    const result = await submitPreparedCalls(options);
    if (result.success) {
      if (result.error) toast({ title: "Check transaction status", description: result.error,
        status: "warning", duration: 6000 });
      return true;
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
