import type { ERC5792Call } from "../../erc5792Types";
import type { SwapTxEntry } from "./types";

// Local-only constraints cannot be injected through a runtime message.
const guards = new WeakMap<readonly SwapTxEntry[], () => void>();
export function bindSwapReviewGuard(entries: readonly SwapTxEntry[], check: () => void) {
  guards.set(entries, check);
}

/** Snapshot the earliest limit once. Ordinary sends and staking have no deadline. */
export function swapReviewGuard(entries: readonly SwapTxEntry[]): () => void {
  const check = guards.get(entries);
  let deadline = Infinity;
  for (const { reviewExpiresAt } of entries) {
    if (reviewExpiresAt === undefined) continue;
    if (!Number.isSafeInteger(reviewExpiresAt)) throw Error("Invalid quote expiry");
    deadline = Math.min(deadline, reviewExpiresAt);
  }
  return () => {
    check?.();
    if (Date.now() >= deadline) throw Error("Quotes expired. Remaining calls were not sent.");
  };
}

export function reviewedBatchCalls(entries: readonly SwapTxEntry[]): ERC5792Call[] {
  return entries.map(({ tx }) => ({
    to: tx.to as `0x${string}`,
    data: (tx.data ?? "0x") as `0x${string}`,
    value: (tx.value ?? "0x0") as `0x${string}`,
  }));
}
