import { getStoredResolvedChainById } from "@/lib/chains";
import { assertSwapRpcCurrent, type SwapRoute } from "@/constants/swapSubmission";
import { matchesSwapReceipt, waitForPrerequisite } from "./prerequisite";
import { isTransactionBroadcastRejected } from "../../localSigning/broadcastRejection";
import { eoaExecutionSigner, type EoaSigningMaterial } from "../../eoaExecution/signer";
import { assertLocalAccountEffectBinding } from "../../accounts/localEffectBoundary";
import {
  isBroadcastOutcomeUncertain,
} from "../../localSigner";
import { applyReceiptToHistory, startReceiptPolling } from "../../forceInclusion/receiptPoller";
import type { PinnedTxRequest } from "../../requests/pendingTxStorage";
import type { Account } from "../../types";
import { updateTxInHistory } from "../../txHistoryStorage";
import { handleTransactionFailure } from "../failure";
import type { GasOverrides } from "../localExecution";
import { activeAbortControllers } from "../runtime";

/** Broadcast one pre-nonced local swap leg and preserve ambiguous hashes. */
export async function broadcastSwapTxLocal(
  txId: string,
  pending: PinnedTxRequest,
  account: Account,
  privateKey: EoaSigningMaterial,
  nonce: number,
  rpcUrl?: string,
  customChainMeta?: {
    name: string;
    nativeCurrency?: { name: string; symbol: string; decimals: number };
    explorer?: string;
  },
  gasOverrides?: GasOverrides,
  assertCurrent?: () => void,
  swapRoute?: SwapRoute,
  prerequisite = false,
): Promise<{
  success: boolean;
  txHash?: string;
  error?: string;
  broadcastUncertain?: boolean;
  rejected?: true;
}> {
  const abortController = new AbortController();
  activeAbortControllers.set(txId, abortController);

  let submittedHash: string | undefined;
  try {
    assertCurrent?.();
    const txForSigning = gasOverrides
      ? {
          ...pending.tx,
          data: pending.tx.data ?? "0x",
          value: pending.tx.value ?? "0x0",
          nonce,
          gas: gasOverrides.gasLimit,
          maxFeePerGas: gasOverrides.maxFeePerGas,
          maxPriorityFeePerGas: gasOverrides.maxPriorityFeePerGas,
          gasPrice: undefined,
        }
      : {
          ...pending.tx,
          data: pending.tx.data ?? "0x",
          value: pending.tx.value ?? "0x0",
          nonce,
        };

    const result = await eoaExecutionSigner(privateKey).signAndBroadcast(
      txForSigning,
      rpcUrl,
      customChainMeta,
      async () => {
        if (typeof swapRoute === "object")
          assertSwapRpcCurrent(swapRoute, await getStoredResolvedChainById(pending.tx.chainId));
        await assertLocalAccountEffectBinding(account);
        // The device signer awaits its final credential check before committing.
        return assertCurrent;
      },
      swapRoute,
    );
    const txHash = result.txHash;
    submittedHash = txHash;

    // Private mempools may simulate each leg against mined state.
    if (prerequisite && !result.broadcastUncertain && !result.receipt) {
      await updateTxInHistory(txId, { status: "pending", txHash });
      const receipt = rpcUrl ? await waitForPrerequisite(rpcUrl, txHash) : null;
      if (matchesSwapReceipt(receipt, txHash)) result.receipt = receipt;
      else result.broadcastUncertain = true;
    }
    if (txHash && result.receipt) {
      const succeeded = await applyReceiptToHistory(
        txId,
        txHash,
        pending.tx.chainId,
        result.receipt,
        { rpcUrl, signedGasLimit: result.signedGasLimit },
      );
      if (!succeeded) {
        return { success: false, txHash, error: "Transaction reverted onchain" };
      }
    } else {
      await updateTxInHistory(txId, {
        status: "pending",
        txHash,
        broadcastUncertain: result.broadcastUncertain === true,
      });
      if (txHash) startReceiptPolling(txId, txHash, pending.tx.chainId, result.signedGasLimit);
    }
    return {
      success: true,
      txHash,
      broadcastUncertain: isBroadcastOutcomeUncertain(result),
    };
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : "Unknown error";
    if (submittedHash) {
      startReceiptPolling(txId, submittedHash, pending.tx.chainId);
      return { success: false, txHash: submittedHash, error: "Submitted, but history update failed. Check Activity." };
    }
    if (isTransactionBroadcastRejected(error)) return { success: false, rejected: true, error: error.message };
    await handleTransactionFailure(txId, pending, errorMessage).catch(() => undefined);
    return { success: false, error: errorMessage };
  } finally {
    activeAbortControllers.delete(txId);
  }
}
