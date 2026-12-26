import type { TransactionParams } from "../../bankr/submission";
import type { BridgeMeta, SwapMeta } from "../../txHistoryStorage";

export interface SwapTxEntry {
  tx: TransactionParams;
  origin: string;
  favicon: string | null;
  functionName?: string;
  swapMeta?: SwapMeta;
  refillRetry?: import("../../history/refillRetry").RefillRetry;
  bridge?: BridgeMeta;
  /** Transient limit for the reviewed group across all signer paths. Never persisted. */
  reviewExpiresAt?: number;
  /** Only the first entry carries this review binding. Never copied to history. */
  reviewedSwapRpc?: string;
  /** Worker-pinned quote or a direct transfer. Never stored in Activity. */
  rescueOutput?: { recipient: string; token: string; minimum: string; chainId: number; quoteKey?: string };
}

export interface SwapAccountLock {
  accountId?: string;
  fromAddress?: string;
}

export interface SwapExecutionResult {
  broadcastRejected?: true;
  success: boolean;
  txIds?: string[];
  error?: string;
}

export type { GasOverrides as SwapGasOverride } from "../localExecution";
