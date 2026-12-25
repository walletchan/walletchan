import { supportsEoa7702Execution } from "@/chrome/hardware/accountCapabilities";
/**
 * Resolve the EIP-7702 plan for a PK/SP batch confirmation surface.
 *
 * Asks the background script (`getDelegationStatus`) what delegate would be
 * used if the batch were confirmed right now. Returns the resolved strategy
 * (atomic-7702, auto-sequential, atomic-bankr) along with the data the
 * confirmation UI needs to render the authorization banner.
 *
 * Bankr/impersonator inputs short-circuit to a known strategy without
 * hitting background — the resolver only matters for PK/SP accounts.
 */

import { useEffect, useState } from "react";

type Address = `0x${string}`;

export type BatchStrategy =
  | "atomic-bankr" // Bankr API atomic batch
  | "atomic-7702" // PK/SP local-signing atomic via EIP-7702
  | "auto-sequential" // PK/SP sequential broadcasts (fallback)
  | "view-only" // Impersonator — no execution
  | "loading";

export interface BatchPlan {
  strategy: BatchStrategy;
  /** Delegate WalletChan would authorize / has authorized. */
  delegate: Address | null;
  /** True when a fresh authorization signature is bundled into the tx. */
  needsAuthorization: boolean;
  /** Source of the resolved delegate, for diagnostics + UI label. */
  source: "onchain" | "default" | "none" | null;
  /**
   * The EOA's current onchain delegation, if any. Surfaced so the
   * confirmation banner can distinguish a fresh "Smart account setup" from
   * a "Replacing existing delegation" case (where the EOA is already
   * delegated to some non-7821-compatible contract that we're about to swap
   * out for the WalletChan default).
   */
  onchainDelegate: Address | null;
}

const LOADING: BatchPlan = {
  strategy: "loading",
  delegate: null,
  needsAuthorization: false,
  source: null,
  onchainDelegate: null,
};

/** Never show a previous account or request's plan while a lookup is pending. */
export function useBatchPlan(args: {
  accountId: string | null;
  accountType: string | null;
  chainId: number | null;
  requestId?: string;
  singleDirect?: boolean;
}) {
  const { accountId, accountType, chainId, requestId, singleDirect } = args;
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify([accountId, accountType, chainId, requestId, singleDirect, attempt]);
  const [resolved, setResolved] = useState<{ key: string; plan: BatchPlan }>();
  useEffect(() => {
    if (!accountType || !chainId) return;
    const commit = (plan: BatchPlan) => setResolved({ key, plan });
    if (accountType === "bankr") return commit({ ...LOADING, strategy: "atomic-bankr" });
    if (accountType === "impersonator") return commit({ ...LOADING, strategy: "view-only" });
    const fallback: BatchPlan = { ...LOADING, strategy: "auto-sequential" };
    if (!supportsEoa7702Execution(accountType) || !accountId || (singleDirect && accountType === "gridplus")) return commit(fallback);

    let cancelled = false;
    function read(retry: boolean) {
      chrome.runtime.sendMessage(
        { type: "getDelegationStatus", accountId, chainId },
        (result?: import("@/chrome/delegation/types").DelegationStatusResponse | { success: false }) => {
          const failed = chrome.runtime.lastError;
          if (cancelled) return;
          if (failed || !result?.success || !result.delegate) {
            if (retry) return read(false);
            return commit(fallback);
          }
          commit({
            strategy: "atomic-7702",
            delegate: result.delegate,
            needsAuthorization: result.needsAuthorization,
            source: result.source,
            onchainDelegate: result.onchainDelegate,
          });
        },
      );
    }
    read(accountType === "gridplus");
    return () => { cancelled = true; };
  }, [key, accountId, accountType, chainId, singleDirect]);

  const plan = resolved?.key === key ? resolved.plan : LOADING;
  const unavailable = accountType === "gridplus" && !singleDirect && plan.strategy === "auto-sequential";
  // One native call can execute immediately, but adding calls requires a
  // separate delegation capability check. Never apply it to this direct send.
  const execution: BatchPlan = singleDirect ? { ...LOADING, strategy: "auto-sequential" } : plan;
  return { ...execution, editingStrategy: plan.strategy, unavailable, retry: () => setAttempt(n => n + 1) };
}
