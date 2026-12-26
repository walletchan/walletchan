"use client";

import { useState, useEffect, useRef } from "react";
import { usePublicClient } from "wagmi";
import { parseEther } from "viem";
import {
  getBestQuote,
  getQuote,
  getQuoteViaBnkrw,
} from "@walletchan/wchan-swap";
import { CHAIN_RPC_URLS } from "../../wagmiConfig";
import type {
  SwapDirection,
  RoutePreference,
  WchanQuote,
} from "@walletchan/wchan-swap";

const DEBOUNCE_MS = 500;

interface UseSwapQuoteParams {
  chainId: number;
  direction: SwapDirection;
  amount: string; // human-readable (e.g. "0.1")
  enabled: boolean;
  routePreference?: RoutePreference;
}

function fetchQuote(
  chainId: number,
  direction: SwapDirection,
  amountIn: bigint,
  routePreference: RoutePreference
): Promise<WchanQuote> {
  const rpcUrl = CHAIN_RPC_URLS[chainId];
  if (!rpcUrl) throw new Error(`No RPC URL for chain ${chainId}`);
  switch (routePreference) {
    case "direct":
      return getQuote(rpcUrl, chainId, direction, amountIn);
    case "via-bnkrw":
      return getQuoteViaBnkrw(rpcUrl, chainId, direction, amountIn);
    default:
      return getBestQuote(rpcUrl, chainId, direction, amountIn);
  }
}

export function useSwapQuote({
  chainId,
  direction,
  amount,
  enabled,
  routePreference = "auto",
}: UseSwapQuoteParams) {
  const client = usePublicClient({ chainId });
  const [quote, setQuote] = useState<WchanQuote | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef(0);

  useEffect(() => {
    if (!enabled || !amount || !client) {
      setQuote(null);
      setError(null);
      return;
    }

    let parsed: bigint;
    try {
      parsed = parseEther(amount);
    } catch {
      setQuote(null);
      setError(null);
      return;
    }

    if (parsed <= 0n) {
      setQuote(null);
      return;
    }

    const id = ++abortRef.current;
    setIsLoading(true);
    setError(null);

    const timer = setTimeout(async () => {
      try {
        const result = await fetchQuote(
          chainId,
          direction,
          parsed,
          routePreference
        );
        if (abortRef.current === id) {
          setQuote(result);
          setIsLoading(false);
        }
      } catch (err) {
        if (abortRef.current === id) {
          setQuote(null);
          setError(err instanceof Error ? err.message : "Quote failed");
          setIsLoading(false);
        }
      }
    }, DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      if (abortRef.current === id) {
        setIsLoading(false);
      }
    };
  }, [client, chainId, direction, amount, enabled, routePreference]);

  return { quote, isLoading, error };
}
