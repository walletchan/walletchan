import { isTransactionBroadcastRejected } from "../../localSigning/broadcastRejection";
import { swapReviewGuard } from "./review";
import { getAccountById } from "../../accountStorage";
import { attachClearSignedMetaToHistory } from "../../clearSignedMetaSnapshot";
import { getNextNonce, releaseUnusedNonce } from "../../forceInclusion/nonceManager";
import { applyReceiptToHistory, startReceiptPolling } from "../../forceInclusion/receiptPoller";
import { fetchReceipt } from "../../forceInclusion/receiptRpc";
import { ensureLedgerSigningSession } from "../../ledger/session";
import { signAndBroadcastLedgerTransaction } from "../../ledger/signing";
import { getAuthCeremonyEpoch, isCurrentAuthCeremonyEpoch } from "../../authTransition";
import { getPasswordType, isWalletUnlocked } from "../../sessionCache";
import { ensureTrezorSigningSession } from "../../trezor/session";
import { signAndBroadcastTrezorTransaction } from "../../trezor/signing";
import { createTrezorOperationId } from "../../trezor/operationId";
import { pinnedTxRequest } from "../../requests/pinnedRequest";
import type { KeycardShellAccount, LedgerAccount, TrezorAccount } from "../../types";
import { addTxToHistory, discardUnbroadcastTx, updateTxInHistory } from "../../txHistoryStorage";
import { getStoredResolvedChainById } from "@/lib/chains";
import type {
  SwapExecutionResult,
  SwapGasOverride,
  SwapTxEntry,
} from "./types";

// Hardware signers normally return only a hash. Own polling for prerequisites
// until they settle or we hand them back to Activity without continuing.
async function waitForPrerequisite(rpcUrl: string, hash: string) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const receipt = await fetchReceipt(rpcUrl, hash).catch(() => null);
    if (Date.now() >= deadline) break;
    if (receipt) return receipt;
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  return null;
}

/** Execute reviewed, ordered calls with one hardware device approval per leg. */
export async function executeHardwareSwap(
  transactions: SwapTxEntry[],
  chainName: string,
  account: KeycardShellAccount | LedgerAccount | TrezorAccount,
  gasEstimates?: SwapGasOverride[],
): Promise<SwapExecutionResult> {
  const assertCurrent = swapReviewGuard(transactions);
  if (account.type === "ledger" || account.type === "keycardShell") await ensureLedgerSigningSession("");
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
    let reserved: number | undefined;
    let committed = false;
    let publishedTxHash: string | null = null;

    try {
      assertCurrent();
      await assertAccountAndSession();
      const nonce = await getNextNonce(account.address, entry.tx.chainId);
      reserved = nonce;
      assertCurrent();
      const signerInput = {
        opId: account.type === "trezor" ? createTrezorOperationId() : txId,
        tx: { ...entry.tx, nonce },
        gasOverrides: gasOverride,
        beforeBroadcast: async () => {
          await assertAccountAndSession();
          assertCurrent();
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
          assertCurrent();
        },
      };
      const result = account.type === "ledger" || account.type === "keycardShell"
        ? await signAndBroadcastLedgerTransaction({ ...signerInput, account })
        : await signAndBroadcastTrezorTransaction({ ...signerInput, account });
      publishedTxHash = result.txHash;

      const { txHash, broadcastUncertain, signedGasLimit } = result;
      const { chainId } = entry.tx;
      const hasNext = index + 1 < transactions.length;
      await updateTxInHistory(txId, {
        status: "pending",
        txHash,
        broadcastUncertain: broadcastUncertain === true,
      });
      if (!hasNext && !result.receipt && !broadcastUncertain) {
        startReceiptPolling(txId, txHash, chainId);
        continue;
      }

      const rpcUrl = (await getStoredResolvedChainById(chainId))?.rpcUrl;
      const receipt = result.receipt ?? (rpcUrl && !broadcastUncertain
        ? await waitForPrerequisite(rpcUrl, txHash)
        : null);
      if (broadcastUncertain || typeof receipt?.transactionHash !== "string" ||
          receipt.transactionHash.toLowerCase() !== txHash.toLowerCase() ||
          !["0x0", "0x1", "success", "reverted", 0, 1, 0n, 1n].includes(receipt.status)) {
        startReceiptPolling(txId, txHash, chainId);
        return {
          success: true,
          txIds,
          error: "Transaction unconfirmed. Remaining transactions were not sent. Check Activity before trying again.",
        };
      }

      const succeeded = await applyReceiptToHistory(txId, txHash, chainId, receipt, {
        rpcUrl, signedGasLimit,
      });
      if (!succeeded) {
        return {
          success: true,
          txIds,
          error: "Transaction reverted. Remaining transactions were not sent.",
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
      if (reserved !== undefined) releaseUnusedNonce(account.address, entry.tx.chainId, reserved);
      const message = error instanceof Error ? error.message : "Hardware transaction failed";
      if (committed && index === 0 && isTransactionBroadcastRejected(error) &&
          await discardUnbroadcastTx(txId).catch(() => false)) {
        return { success: false, broadcastRejected: true, error: message };
      }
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
