import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { needsQuoteReview } from "../quoteReview";
import { parseEther, formatUnits } from "viem";

export interface SwapQuote {
  reviewExpiresAt?: number;
  buyAmount: string;
  sellAmount: string;
  buyToken: string;
  sellToken: string;
  gas: string;
  gasPrice: string;
  totalNetworkFee: string;
  liquidityAvailable: boolean;
  minBuyAmount: string;
  allowanceTarget: string;
  issues: {
    allowance?: {
      spender: string;
      actual: string;
      expected: string;
    };
    balance?: {
      token: string;
      actual: string;
      expected: string;
    };
  };
  fees: {
    integratorFee?: {
      amount: string;
      token: string;
      type: string;
    };
    zeroExFee?: {
      amount: string;
      token: string;
      type: string;
    };
  };
  route: {
    fills: Array<{
      from: string;
      to: string;
      source: string;
      proportionBps: string;
    }>;
  };
  // Only present on /quote responses
  transaction?: {
    to: string;
    data: string;
    value: string;
    gas: string;
    gasPrice: string;
  };
}

interface UseSwapQuoteParams {
  sellToken: string;
  buyToken: string;
  sellAmountEth: string; // Human-readable ETH amount
  taker?: string;
  slippageBps?: number;
  enabled?: boolean;
}

export function useSwapQuote({
  sellToken,
  buyToken,
  sellAmountEth,
  taker,
  slippageBps,
  enabled = true,
}: UseSwapQuoteParams) {
  const request = useMemo(() => {
    if (!enabled || !sellToken || !buyToken || !sellAmountEth) return null;
    try {
      const amount = parseEther(sellAmountEth);
      if (amount <= 0n) return null;
      const params = new URLSearchParams({ sellToken, buyToken, sellAmount: amount.toString() });
      if (taker) params.set("taker", taker);
      if (slippageBps !== undefined) params.set("slippageBps", String(slippageBps));
      return params;
    } catch {
      return "invalid";
    }
  }, [enabled, sellToken, buyToken, sellAmountEth, taker, slippageBps]);

  const [result, setResult] = useState<{
    request: URLSearchParams;
    signal: AbortSignal;
    quote: SwapQuote | null;
    error: string | null;
  } | null>(null);
  const active = useRef<AbortController | null>(null);

  const fetchPrice = useCallback(async () => {
    if (!request || request === "invalid") return;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setResult(null);
    try {
      const quote = await fetchSwap("price", request, controller.signal);
      if (!quote.liquidityAvailable) throw new Error("No liquidity available for this pair");
      if (!controller.signal.aborted) setResult({ request, signal: controller.signal, quote, error: null });
    } catch (err) {
      if (!controller.signal.aborted) {
        setResult({
          request, signal: controller.signal, quote: null,
          error: err instanceof Error ? err.message : "Failed to fetch price",
        });
      }
    }
  }, [request]);

  useEffect(() => {
    const timer = setTimeout(fetchPrice, 500);
    return () => {
      clearTimeout(timer);
      active.current?.abort();
    };
  }, [fetchPrice]);

  // Match during render, before the debounce or effect cleanup can run.
  const current = result?.request === request ? result : null;
  const quote = current?.quote ?? null;
  const error = request === "invalid" ? "Invalid amount" : current?.error ?? null;
  const isLoading = !!request && request !== "invalid" && !current;

  const fetchFirmQuote = useCallback(
    async (takerAddress: string): Promise<SwapQuote | null> => {
      const signal = current?.signal;
      if (!quote || !request || request === "invalid" || !signal || signal.aborted) return null;
      const params = new URLSearchParams(request);
      params.set("taker", takerAddress);
      const firm = await fetchSwap("quote", params, signal);
      if (signal.aborted) return null;
      if (needsQuoteReview(quote, firm)) {
        // Refresh the visible amounts and fees, but never reuse executable calldata.
        setResult({ request, signal, quote: { ...firm, transaction: undefined }, error: null });
        throw new Error("The minimum received or fees changed. Review the updated quote before swapping.");
      }
      return firm;
    },
    [request, quote, current]
  );

  return { quote, isLoading, error, refetch: fetchPrice, fetchFirmQuote };
}

async function fetchSwap(
  endpoint: "price" | "quote",
  params: URLSearchParams,
  signal: AbortSignal,
): Promise<SwapQuote> {
  const response = await fetch(`/api/swap/${endpoint}?${params}`, { signal });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || data.reason || `API error: ${response.status}`);
  }
  return data;
}

export function formatTokenAmount(
  amount: string,
  decimals: number,
  displayDecimals = 6
): string {
  const formatted = formatUnits(BigInt(amount), decimals);
  const num = parseFloat(formatted);
  if (num === 0) return "0";
  if (num < 0.000001) return "< 0.000001";
  return num.toFixed(displayDecimals).replace(/\.?0+$/, "");
}
