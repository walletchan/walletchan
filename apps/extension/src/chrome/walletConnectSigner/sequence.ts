import { getStoredRpcUrl } from "@/lib/chains";
import { applyReceiptToHistory, startReceiptPolling } from "../forceInclusion/receiptPoller";
import { fetchTxByHash } from "../forceInclusion/receiptRpc";
import { waitForPrerequisite } from "../transactions/swaps/prerequisite";
import { swapReviewGuard } from "../transactions/swaps/review";
import type { SwapExecutionResult, SwapGasOverride, SwapTxEntry } from "../transactions/swaps/types";
import { isWalletRejection } from "./rejection";
import { addTxToHistory, discardRejectedWalletTransaction, updateTxInHistory } from "../txHistoryStorage";
import type { WalletConnectAccount } from "../types";
import { signerFor } from "./pairing";
import { callFingerprint, remoteTransaction } from "./payload";

export interface SequenceTracker {
  authorize(): Promise<void>;
  submitted(hash: string, fingerprint: string): Promise<void>;
  received(receipt: unknown): Promise<void>;
}

/** A remote wallet selects nonces and broadcasts. Never queue a dependent leg before its prerequisite settles. */
export async function executeRemoteSequence(
  account: WalletConnectAccount, entries: SwapTxEntry[], chainName: string,
  gas?: SwapGasOverride[], tracker?: SequenceTracker,
): Promise<SwapExecutionResult> {
  const txIds: string[] = [];
  let submitted = false;
  try {
    const assertFresh = swapReviewGuard(entries);
    const chainId = entries[0].tx.chainId;
    const rpcUrl = await getStoredRpcUrl(chainId);
    if (!rpcUrl) throw new Error("Missing network RPC");
    const send = await signerFor(account, chainId, "eth_sendTransaction");
    for (const [index, entry] of entries.entries()) {
      assertFresh();
      if (entry.tx.chainId !== chainId) throw new Error("Network changed");
      const { request, reviewed } = remoteTransaction(entry.tx, account.address, gas?.[index]);
      const fingerprint = callFingerprint(reviewed.from, reviewed.to, reviewed.value ?? "0", reviewed.data ?? "0x");
      const id = crypto.randomUUID();
      let dispatched = false;
      let hash: string;
      try {
        hash = await send([request], async () => {
          await addTxToHistory({
            id, status: "processing", tx: reviewed,
            remoteCallFingerprint: fingerprint,
            origin: entry.origin, favicon: entry.favicon,
            chainName, chainId, createdAt: Date.now(), accountType: account.type, accountId: account.id,
            functionName: entry.functionName, swapMeta: entry.swapMeta, bridge: entry.bridge,
          });
          txIds.push(id);
          await tracker?.authorize();
          assertFresh();
          dispatched = true;
        });
        if (typeof hash !== "string" || !/^0x[0-9a-f]{64}$/i.test(hash)) throw new Error("Missing transaction hash. Check your wallet before retrying.");
      } catch (error) {
        const message = error instanceof Error ? error.message : "Wallet request interrupted";
        if (txIds.includes(id) && isWalletRejection(message)) {
          await discardRejectedWalletTransaction(id);
          txIds.pop();
        } else if (txIds.includes(id)) await updateTxInHistory(id, {
          status: "failed", error: message, completedAt: Date.now(),
          broadcastUncertain: dispatched && !message.startsWith("Rejected"),
        });
        throw error;
      }
      submitted = true;
      try {
        // Persist the bundle hash before any other post-broadcast work.
        await tracker?.submitted(hash, fingerprint);
        await updateTxInHistory(id, { status: "pending", txHash: hash });
        if (!tracker && index === entries.length - 1) {
          startReceiptPolling(id, hash, chainId);
          continue;
        }
        const receipt = await waitForPrerequisite(rpcUrl, hash);
        if (receipt?.transactionHash?.toLowerCase() !== hash.toLowerCase() || !["0x1", "0x0"].includes(receipt.status)) {
          throw new Error("Transaction unconfirmed. Check Activity before continuing.");
        }
        const actual = await fetchTxByHash(rpcUrl, hash);
        if (actual?.hash?.toLowerCase() !== hash.toLowerCase() ||
            actual.from?.toLowerCase() !== account.address.toLowerCase() ||
            actual.to?.toLowerCase() !== reviewed.to?.toLowerCase() ||
            actual.input?.toLowerCase() !== (reviewed.data ?? "0x").toLowerCase() ||
            BigInt(actual.value) !== BigInt(reviewed.value ?? 0)) {
          throw new Error("The wallet transaction differs from the reviewed call.");
        }
        const success = await applyReceiptToHistory(id, hash, chainId, receipt, { rpcUrl });
        await tracker?.received(receipt);
        if (!success) throw new Error("Transaction reverted.");
      } catch (error) {
        startReceiptPolling(id, hash, chainId);
        throw error;
      }
    }
    return { success: true, txIds };
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Connected wallet unavailable";
    return { success: submitted, txIds, error: submitted ? message + " No further calls were sent." : message };
  }
}
