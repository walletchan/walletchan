import type { Submission } from "@/app/submittedTransaction";
import type { CrossDappBatch } from "@/chrome/crossDappBatch/storage";
import { holdsWalletReview } from "./useWalletConnectReview";
import type { Flight } from "@/chrome/walletConnectSigner/flights";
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
        // A remote transaction is removed from the actionable queue before
        // dispatch. Read the queue, flights and staged batch together, including on focus recovery.
        const stored = await chrome.storage.local.get(["pendingTxRequests", "walletConnectSignerFlights", "crossDappBatch"]);
        if (disposed || resolved || currentRevision !== revision || awaitingNativeBroadcast.has(requestId) || holdsWalletReview("tx", requestId)) return;
        const pending = stored.pendingTxRequests as { id: string }[] | undefined;
        if (requestId && pending?.some((request) => request.id === requestId)) return;
        const flights = stored.walletConnectSignerFlights as Flight[] | undefined;
        if (flights?.some(flight => flight.kind === "tx" && flight.id === requestId)) return;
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
      if (area === "local" && (changes.pendingTxRequests || changes.walletConnectSignerFlights)) void reconcile();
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
