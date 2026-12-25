import type { CompletedTransaction } from "@/chrome/txHistoryStorage";

export type Submission = Promise<{ success: boolean; txIds?: string[]; error?: string }>;
export interface SubmittedTransaction {
  id: string;
  submission?: Submission;
  batch?: boolean;
}

// Subscribe before the first read. A confirmation can arrive on either side of the
// IndexedDB write. Only the submitting renderer follows it, never the newest row.
export function watchSubmittedTransaction(
  { id, submission, batch }: SubmittedTransaction,
  finish: (tx: CompletedTransaction | null) => void,
) {
  let closed = false;
  let revision = 0;
  let exactId = submission ? undefined : id;
  const close = () => {
    closed = true;
    clearTimeout(timeout);
    chrome.runtime.onMessage.removeListener(onChange);
  };
  const settle = (tx: CompletedTransaction | null) => {
    if (closed) return;
    close();
    finish(tx);
  };
  const read = async (txId: string) => {
    const tx = await chrome.runtime.sendMessage({ type: "getTxHistoryItem", txId }) as CompletedTransaction | null;
    return tx?.id === txId ? tx : null;
  };
  const refresh = async (target: string) => {
    const request = ++revision;
    try {
      let tx = await read(target);
      // Legacy sequential bundles write one history item per call.
      if (!tx && batch && target === id && !closed && request === revision) tx = await read(id + ":0");
      if (tx && request === revision) settle(tx);
    } catch {
      // A worker wakeup can interrupt a read. A subsequent write or the fallback wins.
    }
  };
  function onChange(message: { type?: string; txId?: string; changedKeys?: string[] }) {
    if (closed || message.type !== "txHistoryUpdated") return;
    const candidate = message.txId;
    if (exactId) {
      if (!candidate || candidate === exactId || (batch && candidate === id + ":0")) void refresh(exactId);
    } else if (candidate && !message.changedKeys && (candidate === id || candidate.startsWith(id + ":"))) {
      // Cross-dapp retries share a draft ID. Only consider a fresh insertion
      // until the worker returns the exact attempt ID.
      void refresh(candidate);
    }
  }
  const timeout = setTimeout(() => settle(null), 15_000);
  chrome.runtime.onMessage.addListener(onChange);
  if (exactId) void refresh(exactId);
  void submission?.then(result => {
    if (closed) return;
    const attempt = result.txIds?.[0];
    if (!result.success || !attempt || (attempt !== id && !attempt.startsWith(id + ":"))) return settle(null);
    exactId = attempt;
    void refresh(attempt);
  }, () => settle(null));
  return close;
}
