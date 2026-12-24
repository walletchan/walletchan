import type { SwapQuoteResponse } from "@/chrome/swapApi";
import { BUNGEE_NATIVE_TOKEN, type BungeeQuoteResponse } from "@walletchan/shared/bungee";

// Exempt routes (including custom WCHAN swaps) omit the integrator fee.
// Compare raw units so a small positive fee rounded to 0.00% never qualifies.
export function hasZeroSwapFee(quote: Pick<SwapQuoteResponse, "fees">) {
  const fee = quote.fees?.integratorFee;
  return quote.fees != null && (fee == null || /^0+$/.test(fee.amount));
}

type FeeQuote = Pick<SwapQuoteResponse, "buyToken" | "sellAmount" | "buyAmount" | "fees" | "feeBps">;

export function swapFeePercent(quote: FeeQuote) {
  if (hasZeroSwapFee(quote)) return "0.00";
  const quoted = feePercentFromBps(quote);
  if (quoted !== null) return quoted;

  // Older APIs omit feeBps. Only then infer the rate from rounded token amounts.
  const fee = quote.fees?.integratorFee;
  if (!fee) return "0.00";
  const inBuyToken = fee.token.toLowerCase() === quote.buyToken.toLowerCase();
  const base = Number(inBuyToken ? quote.buyAmount : quote.sellAmount);
  const rate = Number(fee.amount) / base * 100;
  return Number.isFinite(rate) ? rate.toFixed(2) : "—";
}

export function feePercentFromBps(quote: Pick<BungeeQuoteResponse, "feeBps">) {
  const bps = Number(quote.feeBps);
  return quote.feeBps && Number.isFinite(bps) ? (bps / 100).toFixed(2) : null;
}

// Socket includes the native sell amount in msg.value. Use the quoted input,
// never the editable form amount, which may already belong to the next quote.
export function bridgeExtraValue(
  value: string | undefined,
  input: BungeeQuoteResponse["result"]["input"],
): bigint {
  const address = input?.token?.address?.toLowerCase();
  if (!value || !address) return 0n;
  const native = address === BUNGEE_NATIVE_TOKEN || /^0x0{40}$/.test(address);
  if (native && !/^\d+$/.test(input.amount)) return 0n;
  try {
    const principal = native ? BigInt(input.amount) : 0n;
    if (native && principal === 0n) return 0n;
    const extra = BigInt(value) - principal;
    return extra > 0n ? extra : 0n;
  } catch {
    return 0n;
  }
}

export function reviewedRate(quote: FeeQuote, bridge: boolean) {
  return bridge ? feePercentFromBps(quote) : swapFeePercent(quote);
}

export function summarizeRates(rates: (string | null)[]) {
  if (!rates.length || rates.some(rate => rate === null || !Number.isFinite(Number(rate)))) return null;
  return Math.max(...rates.map(Number)).toFixed(2);
}
