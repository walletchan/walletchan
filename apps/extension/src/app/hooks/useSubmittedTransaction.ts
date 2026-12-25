import { useCallback, useLayoutEffect, useMemo, useState } from "react";
import { unstable_batchedUpdates as batchUpdates } from "react-dom";
import type { AppView } from "@/components/ScreenTransition";
import type { CompletedTransaction } from "@/chrome/txHistoryStorage";
import type { UnshieldOperation } from "@/components/Shield/model/unshield";
import { watchSubmittedTransaction, type Submission, type SubmittedTransaction } from "../submittedTransaction";

type Target = SubmittedTransaction | { unshield: string };

export function useSubmittedTransaction({
  persistent, unlocked, view, setView, requestActivity, openPrivateActivity,
  setSelectedCompletedTx, setSelectedUnshieldOperation,
}: {
  persistent: boolean;
  unlocked: boolean;
  view: AppView;
  setView: (view: AppView) => void;
  requestActivity: () => void;
  openPrivateActivity: () => void;
  setSelectedCompletedTx: (tx: CompletedTransaction | null) => void;
  setSelectedUnshieldOperation: (operation: UnshieldOperation | null) => void;
}) {
  const [target, setTarget] = useState<Target | null>(null);
  // A feature may finish submitting after the user left it, even after a
  // round trip to the same screen. Only callbacks from this visit can navigate.
  const visit = useMemo(() => ({ view, unlocked, active: false }), [view, unlocked]);
  useLayoutEffect(() => {
    visit.active = visit.unlocked;
    return () => { visit.active = false; };
  }, [visit]);

  const open = useCallback((next: Target | null, operation?: UnshieldOperation) => {
    if (!visit.active) return;
    // The extension uses ReactDOM.render. Outside a React event the layout
    // effect would otherwise discard the target while still on the old view.
    batchUpdates(() => {
      requestActivity();
      setSelectedCompletedTx(null);
      setSelectedUnshieldOperation(persistent && operation ? operation : null);
      setTarget(persistent ? next : null);
      setView(persistent && (next || operation) ? "txDetail" : "main");
    });
  }, [persistent, visit, requestActivity, setView, setSelectedCompletedTx, setSelectedUnshieldOperation]);

  const openSubmittedTransaction = useCallback((id?: string, submission?: Submission, batch?: boolean) => {
    open(id ? { id, submission, batch } : null);
  }, [open]);
  const openSubmittedUnshield = useCallback((operation: string | UnshieldOperation) => {
    if (!visit.active) return;
    openPrivateActivity();
    if (typeof operation === "string") open({ unshield: operation });
    else open(null, operation);
  }, [visit, open, openPrivateActivity]);

  // Cancel before another view paints. Back, lock or a newer request must win
  // even when the history read or submission resolves later.
  useLayoutEffect(() => {
    if (!target) return;
    if (view !== "txDetail" || !unlocked) {
      setTarget(null);
      return;
    }
    if ("unshield" in target) {
      let active = true;
      void Promise.all([
        import("@/components/Shield/model/shieldOperation"),
        chrome.runtime.sendMessage({ type: "privacyListShieldOperations" }),
      ]).then(([model, response]) =>
        model.parseShieldOperationListResponse(response)?.withdrawals.find(item => item.id === target.unshield)
      ).catch(() => undefined).then(operation => {
        if (!active) return;
        batchUpdates(() => {
          setTarget(null);
          if (operation) setSelectedUnshieldOperation(operation);
          else setView("main");
        });
      });
      return () => { active = false; };
    }
    return watchSubmittedTransaction(target, tx => {
      batchUpdates(() => {
        setTarget(null);
        if (tx) setSelectedCompletedTx(tx);
        else setView("main");
      });
    });
  }, [target, view, unlocked, setView, setSelectedCompletedTx, setSelectedUnshieldOperation]);

  return { openSubmittedTransaction, openSubmittedUnshield, loadingSubmission: !!target };
}
