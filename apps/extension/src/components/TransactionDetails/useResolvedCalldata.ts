import { useCallback, useEffect, useRef, useState } from "react";
import type { CompletedTransaction } from "@/chrome/txHistoryStorage";

type Snapshot = { key: string; pendingHash?: string; hash?: string; data?: string; error?: string; pending?: boolean };

export function useResolvedCalldata(isOpen: boolean, tx: CompletedTransaction) {
  const { id, txHash, calldataSelector } = tx;
  const key = JSON.stringify([id, tx.chainId, tx.tx.from, tx.tx.to, tx.tx.value, tx.createdAt]);
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const retry = useCallback(() => setSnapshot(undefined), []);
  const current = snapshot?.key === key && (!snapshot.hash || snapshot.hash === txHash) ? snapshot : undefined;
  // Only carry bytes from this worker history record, never the simulation.
  // A different hash/target, sponsored envelope or changed selector invalidates them.
  const carried = (tx.status === "pending" || tx.status === "success") &&
    (!current?.pendingHash || current.pendingHash === txHash) &&
    !tx.sponsoredMeta && !tx.userOperationHash && !current?.hash && current?.data &&
    (current.data === "0x" ? !calldataSelector : current.data.slice(0, 10) === calldataSelector)
    ? current.data : undefined;
  const data = tx.tx.data ?? (current?.hash ? current.data : carried);
  const waitForReceipt = tx.status === "pending" && !!carried;
  // Capture the phase at dispatch without restarting an in-flight lookup on confirmation.
  const pendingRef = useRef(false);
  pendingRef.current = tx.status === "pending";
  const retryConfirmed = tx.status === "success" && !!current?.error && current.pending === true;

  useEffect(() => {
    if (!isOpen || tx.tx.data || waitForReceipt || !txHash) {
      if (tx.tx.data) setSnapshot({ key, hash: txHash, data: tx.tx.data });
      else if (waitForReceipt && txHash) setSnapshot(prev => prev && { ...prev, pendingHash: txHash });
      return;
    }
    if (current?.hash && !retryConfirmed) return;
    let cancelled = false;
    const pending = pendingRef.current;
    chrome.runtime.sendMessage(
      { type: "getTransactionCalldata", txId: id },
      (response: { success?: boolean; data?: string; error?: string } | undefined) => {
        if (cancelled) return;
        if (response?.success && typeof response.data === "string") {
          setSnapshot({ key, hash: txHash, data: response.data });
        } else {
          setSnapshot({ key, hash: txHash, pending, error: response?.error || "Calldata is currently unavailable" });
        }
      },
    );
    return () => { cancelled = true; };
  }, [isOpen, id, key, tx.tx.data, txHash, waitForReceipt, retryConfirmed, current?.hash]);
  return { data, loading: isOpen && !!txHash && !data && !current?.error, error: current?.error ?? null, retry };
}
