import { FLASHBLOCKS_CHAIN_IDS } from "../../constants/networks";
import { getTxHistory, getTxById } from "../txHistoryStorage";
import { receiptDeadline, FORCE_INCLUSION_L2_POLL_DURATION_MS } from "./broadcastPolicy";
import {
  checkAndFinalizeReceipt,
  clearReceiptObservationState,
} from "./receiptFinalizer";

const INITIAL_INTERVAL_MS = 2_000;
const MAX_INTERVAL_MS = 30_000;
const BACKOFF_FACTOR = 1.5;
const FLASHBLOCKS_FAST_INTERVAL_MS = 250;
const FLASHBLOCKS_FAST_PHASE_MS = 5_000;
const activePollers = new Set<string>();

export function startReceiptPolling(
  txId: string,
  txHash: string,
  chainId: number,
  signedGasLimit?: bigint | string,
): void {
  if (activePollers.has(txId)) return;
  activePollers.add(txId);
  pollReceipt(txId, txHash, chainId, signedGasLimit).finally(() => {
    activePollers.delete(txId);
    clearReceiptObservationState(txId);
  });
}

async function pollReceipt(
  txId: string,
  txHash: string,
  chainId: number,
  signedGasLimit?: bigint | string,
): Promise<void> {
  const tx = await getTxById(txId);
  if (tx?.status !== "pending" || tx.txHash !== txHash) return;
  const deadline = receiptDeadline(tx, txHash);
  const end = Number.isFinite(deadline) ? deadline : Date.now() + FORCE_INCLUSION_L2_POLL_DURATION_MS;
  const fastEnd = FLASHBLOCKS_CHAIN_IDS.has(chainId)
    ? (tx.pendingSince ?? tx.createdAt) + FLASHBLOCKS_FAST_PHASE_MS : 0;
  let nextProbe = 0;
  let interval = INITIAL_INTERVAL_MS;
  while (Date.now() < end) {
    const fast = Date.now() < fastEnd;
    await sleep(Math.min(fast ? FLASHBLOCKS_FAST_INTERVAL_MS : interval, end - Date.now()));
    if (Date.now() >= end) break;
    const mode = fast && Date.now() < nextProbe ? "receiptOnly" : "normal";
    if (mode === "normal") nextProbe = Date.now() + INITIAL_INTERVAL_MS;
    if ((await checkAndFinalizeReceipt(txId, txHash, chainId, signedGasLimit, mode)) !== null) return;
    if (!fast) interval = Math.min(interval * BACKOFF_FACTOR, MAX_INTERVAL_MS);
  }
  await checkAndFinalizeReceipt(txId, txHash, chainId, signedGasLimit, Number.isFinite(deadline) ? "final" : "normal");
}

export async function checkPendingTxReceipt(
  txId: string,
  txHash: string,
  chainId: number,
): Promise<"success" | "failed" | null> {
  if (activePollers.has(txId)) return null;
  activePollers.add(txId);
  try {
    const tx = await getTxById(txId);
    if (tx?.status !== "pending" || tx.txHash !== txHash || tx.chainId !== chainId) return null;
    const expired = Date.now() >= receiptDeadline(tx, txHash);
    const result = await checkAndFinalizeReceipt(txId, txHash, chainId, undefined, expired ? "final" : "normal");
    return result === true ? "success" : result === false ? "failed" : null;
  } finally {
    activePollers.delete(txId);
  }
}

export async function resumePendingPollers(): Promise<void> {
  const history = await getTxHistory();
  for (const tx of history) {
    if (tx.status === "pending" && tx.txHash) startReceiptPolling(tx.id, tx.txHash, tx.chainId);
  }
  // Repair a restart between the terminal history write and bundle delivery.
  if (history.some(tx => tx.gasTank && tx.txHash)) {
    const { settleSubmittedBundles } = await import("../batch/bundleStatusStorage");
    await settleSubmittedBundles(history);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
