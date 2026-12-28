import { useState } from "react";
import { formatUnits } from "viem";
import { calculatePriceImpact, type ImpactQuote } from "./priceImpact";

interface Input {
  quote?: ImpactQuote | null;
  sellChainId?: number;
  buyChainId?: number;
  inputUsd: number;
  outputAmount?: string;
  buyTokenDecimals?: number;
  buyTokenPriceUsd: number;
  quoteLoading: boolean;
  reviewContext: unknown[];
}

/** An acknowledgement applies only to the currently reviewed quote and inputs. */
export function useSwapPriceImpactDecision(input: Input) {
  const outputUsd = input.outputAmount && input.buyTokenDecimals !== undefined && input.buyTokenPriceUsd > 0
    ? Number(formatUnits(BigInt(input.outputAmount), input.buyTokenDecimals)) * input.buyTokenPriceUsd
    : 0;
  const priceImpact = input.quoteLoading ? null : calculatePriceImpact(
    input.inputUsd, outputUsd, input.quote, input.sellChainId, input.buyChainId,
  );
  const reviewKey = JSON.stringify([input.reviewContext, input.inputUsd, outputUsd, priceImpact, input.quoteLoading]);
  return { outputUsd, priceImpact, decision: useImpactAcknowledgement(priceImpact, reviewKey) };
}

export function useImpactAcknowledgement(priceImpact: number | null, reviewKey: string) {
  const [state, setState] = useState({ key: reviewKey, acknowledged: false, isOpen: false });
  const current = state.key === reviewKey
    ? state
    : { key: reviewKey, acknowledged: false, isOpen: false };
  // Reset during render so even A → B → A cannot revive an old checkbox.
  if (state.key !== reviewKey) setState(current);
  const requiresAcknowledgement = priceImpact !== null && priceImpact > 3;
  return {
    requiresAcknowledgement,
    blocked: requiresAcknowledgement && !current.acknowledged,
    acknowledged: current.acknowledged,
    isOpen: current.isOpen,
    setAcknowledged: (value: boolean) => setState((previous) =>
      previous.key === reviewKey ? { ...previous, acknowledged: value } : previous),
    setOpen: (value: boolean) => setState((previous) =>
      previous.key === reviewKey ? { ...previous, isOpen: value } : previous),
  };
}
