import { attachClearSignedMetaToHistory } from "../../clearSignedMetaSnapshot";
import { getNextNonce, releaseUnusedNonce } from "../../forceInclusion/nonceManager";
import type { PinnedTxRequest } from "../../requests/pendingTxStorage";
import { pinnedTxRequest } from "../../requests/pinnedRequest";
import { addTxToHistory, updateTxInHistory } from "../../txHistoryStorage";
import type { PrivateKeyAccount, SeedPhraseAccount, GridPlusAccount } from "../../types";
import type { SwapGasOverride, SwapTxEntry } from "./types";

export interface RefilledSequence {
  signer: import("../../eoaExecution/signer").EoaExecutionSigner;
  nonce: number;
  rpcUrl: string;
  historyIds: string[];
  assertCurrent: () => void;
  beforeLeg: (index:number) => Promise<void>;
}

interface PreparedLocalSwap {
  txId: string;
  pending: PinnedTxRequest;
  nonce: number;
}

export async function prepareLocalSwap(
  transactions: SwapTxEntry[],
  chainName: string,
  account: PrivateKeyAccount | SeedPhraseAccount | GridPlusAccount,
  chainId: number,
  checkReview: () => void,
  gasEstimates?: SwapGasOverride[],
  refill?: RefilledSequence,
): Promise<PreparedLocalSwap[]> {
  const prepared: PreparedLocalSwap[] = [];
  const fromAddress = transactions[0].tx.from;

  try {
    for (let index = 0; index < transactions.length; index += 1) {
      const entry = transactions[index];
      const txId = refill?.historyIds[index] ?? crypto.randomUUID();
      const pending = pinnedTxRequest(account, {
        id: txId,
        tx: entry.tx,
        origin: entry.origin,
        favicon: entry.favicon,
        chainName,
        timestamp: Date.now(),
      });
      const nonce = await getNextNonce(fromAddress, chainId);
      prepared.push({ txId, pending, nonce });
      // The nonce RPC may have outlived the quote. Release the reservation
      // before creating any Activity entries for an expired request.
      if (index === 0) checkReview();
      if (refill && nonce !== refill.nonce + index) throw Error("Swap nonce changed");
      if (refill && index === transactions.length - 1) continue; // Refill already owns the final Activity row.
      const gasOverride = gasEstimates?.[index];
      const txForHistory = gasOverride
        ? {
            ...entry.tx,
            ...(refill ? {nonce} : {}),
            gas: gasOverride.gasLimit,
            maxFeePerGas: gasOverride.maxFeePerGas,
            maxPriorityFeePerGas: gasOverride.maxPriorityFeePerGas,
            gasPrice: undefined,
          }
        : entry.tx;
      await addTxToHistory({
        id: txId,
        status: "processing",
        tx: txForHistory,
        origin: entry.origin,
        favicon: entry.favicon,
        chainName,
        chainId,
        createdAt: pending.timestamp,
        accountType: account.type,
        functionName: entry.functionName,
        swapMeta: entry.swapMeta,
        bridge: entry.bridge,
      });
      attachClearSignedMetaToHistory(
        txId,
        { ...entry.tx, to: entry.tx.to ?? undefined },
        chainId,
      );
    }
  } catch (error) {
    releaseUnsent(prepared);
    await failPreparedTail(prepared, "Cancelled because transaction preparation failed");
    throw error;
  }
  return prepared;
}

export function releaseUnsent(tail: PreparedLocalSwap[]) {
  for (let i = tail.length - 1; i >= 0; i--) {
    const { pending, nonce } = tail[i];
    releaseUnusedNonce(pending.tx.from, pending.tx.chainId, nonce);
  }
}

export async function failPreparedTail(
  tail: PreparedLocalSwap[],
  error: string,
): Promise<void> {
  for (const skipped of tail) {
    await updateTxInHistory(skipped.txId, {
      status: "failed",
      error,
      completedAt: Date.now(),
    }).catch(() => undefined);
  }
}
