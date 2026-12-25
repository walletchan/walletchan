import type { CompletedTransaction } from "./types";

// Original receipt status must win over a stale broadcasting label. A mined
// replacement or dropped original never reverses the separate refill.
export function reconcileRefillStage(current: CompletedTransaction, updates: Partial<CompletedTransaction>) {
  if (!current.gasTank?.destinationTxHash || updates.gasTank) return updates;
  const { status } = updates;
  if (status !== "success" && status !== "dropped" && status !== "pending" &&
      !(status === "failed" && (updates.txHash || current.txHash))) return updates;
  const stage = status === "success" ? "confirmed" as const : "pending" as const;
  return {...updates, gasTank:{...current.gasTank,stage}};
}
