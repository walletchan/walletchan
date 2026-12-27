import type { SwapQuote } from "./hooks/useSwapQuote";

export function assertFreshQuote(quote: SwapQuote) {
  const deadline = quote.reviewExpiresAt;
  if (deadline !== undefined && (!Number.isSafeInteger(deadline) || deadline <= Date.now())) {
    throw new Error("Swap quote expired. Refresh the quote and try again.");
  }
}

// The same checks apply before an approval and to the replacement quote after it.
export function needsQuoteReview(shown: SwapQuote, firm: SwapQuote) {
  if (!firm.transaction || !firm.liquidityAvailable ||
      firm.sellToken.toLowerCase() !== shown.sellToken.toLowerCase() ||
      firm.buyToken.toLowerCase() !== shown.buyToken.toLowerCase() ||
      firm.sellAmount !== shown.sellAmount || !/^[1-9]\d*$/.test(firm.minBuyAmount) ||
      BigInt(firm.minBuyAmount) > BigInt(firm.buyAmount)) {
    throw new Error("Failed to get a matching firm quote");
  }
  assertFreshQuote(firm);
  if (BigInt(firm.minBuyAmount) < BigInt(shown.minBuyAmount)) return true;
  for (const key of ["integratorFee", "zeroExFee"] as const) {
    const before = shown.fees?.[key];
    const after = firm.fees?.[key];
    if (before?.token.toLowerCase() !== after?.token.toLowerCase() ||
        before?.amount !== after?.amount || before?.type !== after?.type) return true;
  }
  return false;
}
