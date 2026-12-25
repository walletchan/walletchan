export const MIN_REFILL_USD = "0.10";

// Keep cents exact. The worker uses the same canonical value as the review UI.
export function normalizeRefillAmount(value: unknown, mode: "input" | "stored" = "input"): string | null {
  if (typeof value !== "string" || !/^\d{0,12}(?:\.\d{0,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const amount = (whole.replace(/^0+/, "") || "0") + "." + fraction.padEnd(2, "0");
  if (amount === "0.00") return null;
  if (Number(amount) < Number(MIN_REFILL_USD)) {
    // Honor old custom preferences without falling back to the larger preset.
    return mode === "stored" ? MIN_REFILL_USD : null;
  }
  return amount;
}

export function refillFeeHint(quote: { usd: string; fee: string; baseGasCap?: string }, symbol: string, chain: string) {
  const fee = Number(quote.fee);
  const amount = Math.abs(fee).toLocaleString("en-US", { maximumFractionDigits: 4 });
  const gas = quote.baseGasCap ? " + up to $" + quote.baseGasCap + " gas" : "";
  return `$${quote.usd} ${symbol} refill on ${chain}.\n$${amount} ${fee < 0 ? "savings" : "Relay fee"}${gas}.`;
}
