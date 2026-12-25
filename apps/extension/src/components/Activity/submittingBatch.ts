import { createContext, useState } from "react";
import type { CrossDappBatch } from "@/chrome/crossDappBatch/storage";

// UI only. The background worker owns history and the result sent to each dapp.
type BatchSummary = Pick<CrossDappBatch,
  "createdAt" | "fromAddress" | "chainId" | "chainName"
>;
export const SubmittingBatch = createContext<BatchSummary | null>(null);

export function preparingBatch(
  batch: BatchSummary | null,
  address: string | undefined,
  chainId: number | null | undefined,
  history: readonly { id: string }[],
) {
  if (!batch || (address && address.toLowerCase() !== batch.fromAddress.toLowerCase()) ||
      (chainId != null && chainId !== batch.chainId)) return null;
  // Token fees use the draft ID. Native and Gas Tank attempts append a unique ID.
  const id = `cross-dapp-batch-${batch.createdAt}`;
  return history.some(tx => tx.id === id || tx.id.startsWith(id + ":")) ? null : batch;
}

export function useCrossDappSubmission() {
  const [staged, setCrossDappBatch] = useState<CrossDappBatch | null>(null);
  const [submittingBatch, setSubmitting] = useState<CrossDappBatch | null>(null);
  // Hide the submitting draft without deleting it. If preparation fails, the
  // worker leaves it in storage for another review. Never mask a newer draft.
  const crossDappBatch = staged?.createdAt === submittingBatch?.createdAt ? null : staged;
  function trackSubmission(submission?: Promise<unknown>) {
    if (!submission || !crossDappBatch) return;
    setSubmitting(crossDappBatch);
    const finish = () => setSubmitting(current => current === crossDappBatch ? null : current);
    void submission.then(finish, finish);
  }
  return { crossDappBatch, setCrossDappBatch, submittingBatch, trackSubmission };
}
