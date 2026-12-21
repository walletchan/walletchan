import { BANKR_SUPPORTED_CHAIN_IDS } from "../../../constants/networks";
import { bindPendingBankrCredential } from "../../bankr/credentialBinding";
import type { TransactionParams } from "../../bankr/submission";
import { pinnedTxRequest } from "../../requests/pinnedRequest";
import { beginPendingRequestEffectLease } from "../../requests/pendingRequestResolution";
import { getUnlockedBankrApiKey } from "../bankrSession";
import {
  resolveLockedSwapAccount,
  validateLockedSwapTransactions,
} from "./accountPolicy";
import { encodeBatchCalls } from "../../batch/batchTxEncoding";
import { reviewedBatchCalls, swapReviewGuard } from "./review";
import { processSwapTxBankr } from "./bankrLeg";
import { groupHistoryMetadata } from "./historyMetadata";
import type {
  SwapAccountLock,
  SwapExecutionResult,
  SwapTxEntry,
} from "./types";

/** Submit one reviewed ERC-7821 swap batch through the pinned Bankr account. */
export async function handleExecuteSwapBatch(
  batchTx: { to: string; data: string; value: string },
  originalTransactions: SwapTxEntry[],
  chainId: number,
  chainName: string,
  accountLock?: SwapAccountLock,
): Promise<SwapExecutionResult> {
  if (originalTransactions.length === 0) {
    return { success: false, error: "No transactions provided" };
  }
  if (!BANKR_SUPPORTED_CHAIN_IDS.has(chainId)) {
    return {
      success: false,
      error: "Chain not supported for Bankr API accounts",
    };
  }

  const locked = await resolveLockedSwapAccount(accountLock);
  if (!locked.ok) return { success: false, error: locked.error };
  const validation = validateLockedSwapTransactions(
    originalTransactions,
    locked.account.address,
    chainId,
  );
  if (!validation.ok) return { success: false, error: validation.error };
  if (locked.account.type !== "bankr") {
    return { success: false, error: "Batch swap requires a Bankr account" };
  }

  const expected = encodeBatchCalls(reviewedBatchCalls(originalTransactions), locked.account.address);
  if (batchTx.to.toLowerCase() !== expected.to.toLowerCase() ||
      batchTx.data !== expected.data || batchTx.value !== expected.value) {
    return { success: false, error: "Batch does not match the reviewed calls" };
  }

  const apiKey = await getUnlockedBankrApiKey();
  if (!apiKey) return { success: false, error: "Wallet must be unlocked" };

  const txId = crypto.randomUUID();
  const functionNames = originalTransactions
    .map((transaction) => transaction.functionName || transaction.origin)
    .join(", ");
  const { swapMeta, bridge, origin, favicon } = groupHistoryMetadata(originalTransactions);

  const { estimateGasLimitWithBuffer } = await import("../../gasEstimation");
  const buffered = await estimateGasLimitWithBuffer(
    {
      from: locked.account.address,
      to: batchTx.to,
      data: batchTx.data,
      value: batchTx.value,
      chainId,
    },
    50,
  );
  const batchTxParams: TransactionParams = {
    from: locked.account.address,
    to: batchTx.to,
    data: batchTx.data,
    value: batchTx.value,
    chainId,
    ...(buffered ? { gas: buffered.toString() } : {}),
  };
  const pending = await bindPendingBankrCredential(
    pinnedTxRequest(locked.account, {
      id: txId,
      tx: batchTxParams,
      origin: origin ?? `Batch: ${functionNames}`,
      favicon:
        favicon ?? null,
      chainName,
      timestamp: Date.now(),
      trustedInternal: true,
    }),
  );
  const effectLease = beginPendingRequestEffectLease(
    "internalOperation",
    txId,
  );
  if (!effectLease) {
    return { success: false, error: "Wallet reset is in progress" };
  }

  const leg = await processSwapTxBankr(
    txId,
    pending,
    apiKey,
    `Batch: ${functionNames}`,
    swapMeta,
    bridge,
    effectLease,
    swapReviewGuard(originalTransactions),
  );
  if (leg.kind !== "accepted") {
    return { success: leg.kind !== "failed", error: leg.error, txIds: [txId] };
  }
  return { success: true, txIds: [txId] };
}
