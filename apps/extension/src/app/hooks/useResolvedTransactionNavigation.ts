import type { Submission } from "@/app/submittedTransaction";
import type { CrossDappBatch } from "@/chrome/crossDappBatch/storage";
import { useEffect, useRef } from "react";

// The confirming renderer owns navigation until the worker answers. Other
// renderers still reconcile the durable queue normally.
export const awaitingNativeBroadcast = new Set<string>();
export const awaitingBatchSubmission = new Set<string>();
// A device prompt must stay mounted until signing finishes. The worker can
// consume its draft before the final response reaches this renderer.
export const awaitingDeviceBatch = new Map<string, Submission>();

/** Recover durable request surfaces after another renderer resolves the request. */
export function useResolvedTransactionNavigation({
  enabled, requestId, onResolved, onStaged,
}: {
  enabled: boolean;
  requestId: string | undefined;
  onResolved: () => void;
  onStaged: (batch: CrossDappBatch) => void;
}) {
  const callbacks = useRef({ onResolved, onStaged });
  callbacks.current = { onResolved, onStaged };

  useEffect(() => {
    if (!enabled || !requestId) return;
    let disposed = false;
    let revision = 0;
    let resolved = false;
    const reconcile = async () => {
      const currentRevision = ++revision;
      try {
        const stored = await chrome.storage.local.get(["pendingTxRequests", "crossDappBatch"]);
        if (disposed || resolved || currentRevision !== revision || awaitingNativeBroadcast.has(requestId)) return;
        const pending = stored.pendingTxRequests as { id: string }[] | undefined;
        if (pending?.some((request) => request.id === requestId)) return;
        resolved = true;
        // Adding a revoke stages the original request before removing it from the queue.
        const batch = stored.crossDappBatch as CrossDappBatch | undefined;
        if (batch?.entries.some((entry) =>
          entry.txId === requestId && (!entry.source || entry.source.kind === "eth_sendTransaction")
        )) {
          callbacks.current.onStaged(batch);
        } else {
          callbacks.current.onResolved();
        }
      } catch {
        // An unavailable storage read is not evidence of request resolution.
      }
    };
    const onStorageChanged = (
      changes: Record<string, chrome.storage.StorageChange>, area: string,
    ) => {
      if (area === "local" && changes.pendingTxRequests) void reconcile();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void reconcile();
    };
    chrome.storage.onChanged.addListener(onStorageChanged);
    window.addEventListener("focus", reconcile);
    document.addEventListener("visibilitychange", onVisible);
    void reconcile();
    return () => {
      disposed = true;
      chrome.storage.onChanged.removeListener(onStorageChanged);
      window.removeEventListener("focus", reconcile);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled, requestId]);
}
