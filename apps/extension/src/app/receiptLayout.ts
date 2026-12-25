import { createContext, useLayoutEffect, useMemo, useRef } from "react";
import type { SimulationResult } from "@/chrome/txSimulation";

// No amounts, approvals, calldata or token identities cross the review boundary.
export interface ReceiptLayout {
  id: string;
  chainId?: number;
  rows?: number[];
  calls?: number;
}

export const ReceiptLayoutContext = createContext<ReceiptLayout | null>(null);

export function useReceiptLayout(requestId: string | undefined, detail: boolean) {
  const review = useMemo<ReceiptLayout | null>(() => requestId ? { id: requestId } : null, [requestId]);
  const previous = useRef<ReceiptLayout | null>(null);
  useLayoutEffect(() => {
    if (!detail) previous.current = review;
  }, [review, detail]);
  return detail ? previous.current : review;
}

export function estimatedRows(result: SimulationResult | null) {
  if (!result?.txSuccess || result.simulationFailed) return [];
  const changes = result.nativeChange ? [result.nativeChange, ...result.tokenChanges] : result.tokenChanges;
  return ["out", "in"].map(direction =>
    Math.min(4, new Set(changes.filter(change => change.direction === direction)
      .map(change => change.nft ? change : change.address?.toLowerCase())).size),
  ).filter(Boolean);
}

export function matchesReceipt(layout: ReceiptLayout | null, id: string, chainId: number) {
  return layout?.chainId === chainId && (layout.id === id ||
    (layout.id.startsWith("cross-dapp-batch-") && id.startsWith(layout.id + ":")));
}
