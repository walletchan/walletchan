import { resolveSwapRoute } from "@/constants/swapSubmission";
import { matchesDelegationReview, type DelegationReview } from "../../delegation/review";
import { isGridPlus7702Disabled } from "../../gridplus/executionPolicy";
import { isEoa7702ExecutionAccount } from "../../hardware/accountCapabilities";
import { resolveEoaExecutionSigner } from "../../eoaExecution/signer";
import { pinnedBatchTxRequest } from "../../requests/pinnedRequest";
import { beginPendingRequestEffectLease } from "../../requests/pendingRequestResolution";
import { reviewedBatchCalls, swapReviewGuard } from "./review";
import { resolveActiveDelegate } from "../../../utils/delegationResolution";
import {
  resolveLocalSwapPrivateKey,
  resolveLockedSwapAccount,
  resolveSwapChain,
  validateLockedSwapTransactions,
} from "./accountPolicy";
import { groupHistoryMetadata } from "./historyMetadata";
import type {
  SwapAccountLock,
  SwapExecutionResult,
  SwapGasOverride,
  SwapTxEntry,
} from "./types";

interface AtomicSwapArgs {
  reviewedDelegation: DelegationReview;
  originalTransactions: SwapTxEntry[];
  chainId: number;
  chainName: string;
  accountLock?: SwapAccountLock;
  gasOverrides?: SwapGasOverride;
}

/** Submit a reviewed PK/seed swap as one EIP-7702 + ERC-7821 transaction. */
export async function handleExecuteSwapAtomicPK(
  args: AtomicSwapArgs,
): Promise<SwapExecutionResult> {
  const {
    originalTransactions,
    chainId,
    chainName,
    accountLock,
    gasOverrides,
  } = args;
  if (originalTransactions.length === 0) {
    return { success: false, error: "No transactions provided" };
  }

  const locked = await resolveLockedSwapAccount(accountLock);
  if (!locked.ok) return { success: false, error: locked.error };
  const validation = validateLockedSwapTransactions(
    originalTransactions,
    locked.account.address,
    chainId,
  );
  if (!validation.ok) return { success: false, error: validation.error };
  const account = locked.account;
  if (!isEoa7702ExecutionAccount(account)) {
    return {
      success: false,
      error: isGridPlus7702Disabled(account)
        ? "EIP-7702 is off. Go back to review separate transactions."
        : "Atomic swap requires an EIP-7702 signing account",
    };
  }

  const privateKey = account.type === "gridplus"
    ? await resolveEoaExecutionSigner(account, "", crypto.randomUUID())
    : await resolveLocalSwapPrivateKey(account);
  if (!privateKey) return { success: false, error: "Wallet must be unlocked" };
  const network = await resolveSwapChain(chainId);
  const { rpcUrl } = network;
  const swapRoute = resolveSwapRoute(chainId, originalTransactions, network);
  if (!rpcUrl) {
    return { success: false, error: "Chain has no RPC URL configured" };
  }

  const resolution = await resolveActiveDelegate({
    accountId: account.id,
    accountAddress: account.address as `0x${string}`,
    chainId,
    rpcUrl,
  });
  if (!resolution.delegate) {
    return {
      success: false,
      error:
        "No EIP-7702 delegate available for this account on this chain. Configure a custom delegate in Account Settings or switch chains.",
    };
  }

  const reviewed = args.reviewedDelegation;
  if (!matchesDelegationReview(reviewed, resolution)) {
    return { success: false, error: "Smart account delegation changed. Review the transaction again." };
  }

  const calls = reviewedBatchCalls(originalTransactions);
  const { origin, favicon, ...historyMeta } = groupHistoryMetadata(originalTransactions);
  const functionNames = originalTransactions
    .map((transaction) => transaction.functionName || transaction.origin)
    .filter(Boolean) as string[];

  const bundleId = crypto.randomUUID();
  const pending = pinnedBatchTxRequest(account, {
    id: bundleId,
    params: {
      version: "1.0",
      chainId: `0x${chainId.toString(16)}` as `0x${string}`,
      from: account.address as `0x${string}`,
      calls,
    },
    origin: origin ?? "swap",
    favicon: favicon ?? null,
    chainName,
    chainId,
    timestamp: Date.now(),
    trustedInternal: true,
  });
  const precomputedGasEstimates = gasOverrides
    ? [
        {
          gasLimit: gasOverrides.gasLimit,
          maxFeePerGas: gasOverrides.maxFeePerGas,
          maxPriorityFeePerGas: gasOverrides.maxPriorityFeePerGas,
          baseFee: "0",
          estimatedCostWei: "0",
          nativePriceUsd: null,
          nativeCurrencySymbol: "",
          accountBalance: "0",
          insufficientBalance: false,
          estimationFailed: false,
          dappProvidedGas: false,
        },
      ]
    : undefined;
  const assertCurrent = swapReviewGuard(originalTransactions);
  // Keep this edge lazy to avoid a cycle through the txHandlers facade.
  const { processBatchTransactionAtomic7702InBackground } = await import("../../batchTxHandlers");
  const effectLease = beginPendingRequestEffectLease(
    "internalOperation",
    bundleId,
  );
  if (!effectLease) {
    return { success: false, error: "Wallet reset is in progress" };
  }

  const result = await processBatchTransactionAtomic7702InBackground(
    bundleId,
    pending,
    { id: account.id, address: account.address, type: account.type },
    privateKey,
    resolution.delegate,
    resolution.needsAuthorization,
    functionNames.length ? functionNames : undefined,
    precomputedGasEstimates,
    historyMeta,
    effectLease,
    { onchainDelegate: resolution.onchainDelegate, assertCurrent, swapRoute },
  );
  return { ...result, txIds: [bundleId] };
}
