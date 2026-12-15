import { getAccountById } from "../../accountStorage";
import { attachClearSignedMetaToHistory } from "../../clearSignedMetaSnapshot";
import { getNextNonce, resetNonce } from "../../forceInclusion/nonceManager";
import { applyReceiptToHistory, startReceiptPolling } from "../../forceInclusion/receiptPoller";
import { ensureLedgerSigningSession } from "../../ledger/session";
import { signAndBroadcastLedgerTransaction } from "../../ledger/signing";
import { getAuthCeremonyEpoch, isCurrentAuthCeremonyEpoch } from "../../authTransition";
import { getPasswordType, isWalletUnlocked } from "../../sessionCache";
import { ensureTrezorSigningSession } from "../../trezor/session";
import { signAndBroadcastTrezorTransaction } from "../../trezor/signing";
import { createTrezorOperationId } from "../../trezor/operationId";
import { pinnedTxRequest } from "../../requests/pinnedRequest";
import type { LedgerAccount, TrezorAccount } from "../../types";
import { addTxToHistory, updateTxInHistory } from "../../txHistoryStorage";
import { getStoredResolvedChainById } from "@/lib/chains";
import type {
  SwapExecutionResult,
  SwapGasOverride,
  SwapTxEntry,
} from "./types";

/** Execute reviewed, ordered calls with one hardware device approval per leg. */
export async function executeHardwareSwap(
  transactions: SwapTxEntry[],
  chainName: string,
  account: LedgerAccount | TrezorAccount,
  gasEstimates?: SwapGasOverride[],
): Promise<SwapExecutionResult> {
  if (account.type === "ledger") await ensureLedgerSigningSession("");
  else await ensureTrezorSigningSession("");
  const authEpoch = getAuthCeremonyEpoch();
  const assertSession = () => {
    if (!isCurrentAuthCeremonyEpoch(authEpoch) || !getPasswordType() || !isWalletUnlocked()) {
      throw new Error("Wallet session changed. Review a new swap before continuing.");
    }
  };
  const assertAccountAndSession = async () => {
    const latest = await getAccountById(account.id);
    if (
      !latest ||
      latest.type !== account.type ||
      latest.address.toLowerCase() !== account.address.toLowerCase() ||
      latest.deviceId !== account.deviceId ||
      latest.hdPath !== account.hdPath
    ) {
      throw new Error("Prepared transaction account is no longer available");
    }

    assertSession();
  };
  const txIds: string[] = [];

  for (let index = 0; index < transactions.length; index += 1) {
    const entry = transactions[index];
    const txId = crypto.randomUUID();
    const pending = pinnedTxRequest(account, {
      id: txId,
      tx: entry.tx,
      origin: entry.origin,
      favicon: entry.favicon,
      chainName,
      timestamp: Date.now(),
      trustedInternal: true,
    });
    const gasOverride = gasEstimates?.[index];
    let committed = false;
    let publishedTxHash: string | null = null;

    try {
      await assertAccountAndSession();
      const nonce = await getNextNonce(account.address, entry.tx.chainId);
      const signerInput = {
        opId: account.type === "trezor" ? createTrezorOperationId() : txId,
        tx: { ...entry.tx, nonce },
        gasOverrides: gasOverride,
        beforeBroadcast: async () => {
          await assertAccountAndSession();
          const txForHistory = gasOverride
            ? {
                ...entry.tx,
                nonce,
                gas: gasOverride.gasLimit,
                gasPrice: undefined,
                maxFeePerGas: gasOverride.maxFeePerGas,
                maxPriorityFeePerGas: gasOverride.maxPriorityFeePerGas,
              }
            : { ...entry.tx, nonce };
          await addTxToHistory({
            id: txId,
            status: "processing",
            tx: txForHistory,
            origin: entry.origin,
            favicon: entry.favicon,
            chainName,
            chainId: entry.tx.chainId,
            createdAt: pending.timestamp,
            accountType: account.type,
            functionName: entry.functionName,
            swapMeta: entry.swapMeta,
            bridge: entry.bridge,
            accountId: account.id,
          });
          committed = true;
          txIds.push(txId);
          void attachClearSignedMetaToHistory(
            txId,
            { ...entry.tx, to: entry.tx.to ?? undefined },
            entry.tx.chainId,
          );
          await assertAccountAndSession();
        },
      };
      const result = account.type === "ledger"
        ? await signAndBroadcastLedgerTransaction({ ...signerInput, account })
        : await signAndBroadcastTrezorTransaction({ ...signerInput, account });
      publishedTxHash = result.txHash;

      const resolved = await getStoredResolvedChainById(entry.tx.chainId);
      if (result.txHash && result.receipt) {
        await applyReceiptToHistory(
          txId,
          result.txHash,
          entry.tx.chainId,
          result.receipt,
          { rpcUrl: resolved?.rpcUrl, signedGasLimit: result.signedGasLimit },
        );
      } else {
        await updateTxInHistory(txId, {
          status: "pending",
          txHash: result.txHash,
          broadcastUncertain: result.broadcastUncertain === true,
        });
        if (result.txHash) startReceiptPolling(txId, result.txHash, entry.tx.chainId);
      }

      if (result.broadcastUncertain || result.receipt?.status === "reverted") {
        return {
          success: true,
          txIds,
          error: result.broadcastUncertain
            ? "Transaction broadcast is unconfirmed. Remaining transactions were not sent; check Activity before trying again."
            : "Transaction reverted. Remaining transactions were not sent.",
        };
      }
    } catch (error) {
      if (publishedTxHash) {
        // Once bytes have been sent, a bookkeeping failure must never offer
        // a fresh signing attempt or allow another leg to run.
        startReceiptPolling(txId, publishedTxHash, entry.tx.chainId);
        return { success: true, txIds,
          error: "Transaction submitted, but its history update failed. Remaining transactions were not sent." };
      }
      resetNonce(account.address, entry.tx.chainId);
      const message = error instanceof Error ? error.message : "Hardware transaction failed";
      if (committed) {
        await updateTxInHistory(txId, {
          status: "failed",
          error: message,
          completedAt: Date.now(),
        }).catch(() => undefined);
      }
      return {
        success: index > 0,
        txIds,
        error: `Transaction ${index + 1}/${transactions.length} failed: ${message}`,
      };
    }
  }

  return { success: true, txIds };
}
