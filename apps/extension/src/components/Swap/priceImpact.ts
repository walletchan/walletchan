import { BUNGEE_NATIVE_TOKEN } from "@walletchan/shared/bungee";
import { feeTiers } from "@walletchan/shared/feeTiers";
import type { SwapQuoteResponse } from "@/chrome/swapApi";

export type ImpactQuote = Pick<SwapQuoteResponse,
  "sellToken" | "buyToken" | "sellAmount" | "buyAmount" | "feeBps" | "fees">;

function asset(address: string) {
  if (typeof address !== "string") return;
  if (address === "native" || /^0x0{40}$/i.test(address)) return BUNGEE_NATIVE_TOKEN;
  if (/^0x[0-9a-f]{40}$/i.test(address)) return address.toLowerCase();
}

function units(value: string) {
  if (typeof value !== "string" || !/^[1-9]\d{0,77}$/.test(value)) return 0n;
  const amount = BigInt(value);
  return amount < 2n ** 256n ? amount : 0n;
}

/** Compare the value entering the route with its output before the wallet fee.
 * Leave provider fees in the comparison and never adjust the executable amounts. */
export function calculatePriceImpact(
  inputUsd: number, outputUsd: number, quote?: ImpactQuote | null,
  sellChainId?: number, buyChainId?: number,
) {
  if (!(inputUsd > 0 && outputUsd > 0)) return null;
  const fee = quote?.fees?.integratorFee;
  const bps = feeTiers.find(tier => String(tier.bps) === quote?.feeBps)?.bps;
  if (quote && fee && bps) {
    const token = asset(fee.token);
    const input = token === asset(quote.sellToken) && (fee.chainId == null || fee.chainId === sellChainId);
    const output = token === asset(quote.buyToken) && (fee.chainId == null || fee.chainId === buyChainId);
    const amount = units(fee.amount);
    const base = units(input ? quote.sellAmount : quote.buyAmount);
    // Identical addresses on two chains need a chain ID to identify the fee side.
    // Unverified or excessive fees must never suppress a warning.
    if (token && input !== output && amount && base &&
        amount * 10000n <= (input ? base : base + amount) * BigInt(bps)) {
      const fraction = Number(amount) / Number(base);
      if (input) inputUsd -= inputUsd * fraction;
      else outputUsd += outputUsd * fraction;
    }
  }
  return ((inputUsd - outputUsd) / inputUsd) * 100;
}
