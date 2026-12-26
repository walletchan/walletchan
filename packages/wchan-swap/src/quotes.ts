import { encodeFunctionData, decodeAbiParameters } from "viem";
import { quoterAbi } from "./abis";
import { getAddresses } from "./addresses";
import {
  buildPoolKey,
  buildOldTokenPoolKey,
  isWethCurrency0,
  isWethCurrency0ForOldToken,
} from "./poolKey";
import type { SwapDirection, WchanQuote } from "./types";

export async function getQuote(
  rpcUrl: string,
  chainId: number,
  direction: SwapDirection,
  amountIn: bigint
): Promise<WchanQuote> {
  const { quoter } = getAddresses(chainId);
  const poolKey = buildPoolKey(chainId);

  const wethIs0 = isWethCurrency0(chainId);
  const zeroForOne = direction === "buy" ? wethIs0 : !wethIs0;

  const calldata = encodeFunctionData({
    abi: quoterAbi,
    functionName: "quoteExactInputSingle",
    args: [
      {
        poolKey: {
          currency0: poolKey.currency0,
          currency1: poolKey.currency1,
          fee: poolKey.fee,
          tickSpacing: poolKey.tickSpacing,
          hooks: poolKey.hooks,
        },
        zeroForOne,
        exactAmount: amountIn,
        hookData: "0x",
      },
    ],
  });

  const rpcResponse = await fetch(rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "eth_call",
      params: [{ to: quoter, data: calldata }, "latest"],
    }),
  });

  const json = await rpcResponse.json();
  if (json.error) {
    throw new Error(json.error.message || "Quoter RPC error");
  }

  const data = json.result as `0x${string}`;
  if (!data || data === "0x") throw new Error("Empty quoter response");

  const [amountOut, gasEstimate] = decodeAbiParameters(quoterAbi[0].outputs, data);

  return { amountIn, amountOut, direction, route: "direct" as const, gasEstimate };
}

/**
 * Quote via BNKRW route: WETH↔BNKRW (OLD_TOKEN pool) + BNKRW↔WCHAN (1:1 wrap).
 * Since the wrap hop is 1:1, we only need to quote the WETH↔BNKRW hop.
 */
export async function getQuoteViaBnkrw(
  rpcUrl: string,
  chainId: number,
  direction: SwapDirection,
  amountIn: bigint
): Promise<WchanQuote> {
  const { quoter } = getAddresses(chainId);
  const poolKey = buildOldTokenPoolKey(chainId);

  const wethIs0 = isWethCurrency0ForOldToken(chainId);
  // Buy WCHAN = buy BNKRW with WETH → wrap to WCHAN
  // Sell WCHAN = unwrap WCHAN to BNKRW → sell BNKRW for WETH
  const zeroForOne = direction === "buy" ? wethIs0 : !wethIs0;

  const calldata = encodeFunctionData({
    abi: quoterAbi,
    functionName: "quoteExactInputSingle",
    args: [
      {
        poolKey: {
          currency0: poolKey.currency0,
          currency1: poolKey.currency1,
          fee: poolKey.fee,
          tickSpacing: poolKey.tickSpacing,
          hooks: poolKey.hooks,
        },
        zeroForOne,
        exactAmount: amountIn,
        hookData: "0x",
      },
    ],
  });

  const rpcResponse = await fetch(rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "eth_call",
      params: [{ to: quoter, data: calldata }, "latest"],
    }),
  });

  const json = await rpcResponse.json();
  if (json.error) {
    throw new Error(json.error.message || "Quoter RPC error (via-bnkrw)");
  }

  const data = json.result as `0x${string}`;
  if (!data || data === "0x") throw new Error("Empty quoter response (via-bnkrw)");

  const [amountOut, gasEstimate] = decodeAbiParameters(quoterAbi[0].outputs, data);

  // amountOut from WETH↔BNKRW hop = final WCHAN amount (1:1 wrap)
  return { amountIn, amountOut, direction, route: "via-bnkrw" as const, gasEstimate };
}

/**
 * Fetch both routes in parallel and return the one with higher amountOut.
 * Falls back to the other route if one fails.
 */
export async function getBestQuote(
  rpcUrl: string,
  chainId: number,
  direction: SwapDirection,
  amountIn: bigint
): Promise<WchanQuote> {
  const [directResult, viaBnkrwResult] = await Promise.allSettled([
    getQuote(rpcUrl, chainId, direction, amountIn),
    getQuoteViaBnkrw(rpcUrl, chainId, direction, amountIn),
  ]);

  const describe = (result: PromiseSettledResult<WchanQuote>) =>
    result.status === "fulfilled"
      ? `${result.value.amountOut.toString()} out`
      : `failed (${result.reason})`;
  console.log("[wchan-swap] Route quotes:", {
    direct: describe(directResult),
    viaBnkrw: describe(viaBnkrwResult),
  });

  let best: WchanQuote;
  if (directResult.status === "rejected") {
    if (viaBnkrwResult.status === "rejected") throw directResult.reason;
    best = viaBnkrwResult.value;
  } else {
    best =
      viaBnkrwResult.status === "fulfilled" &&
      viaBnkrwResult.value.amountOut > directResult.value.amountOut
        ? viaBnkrwResult.value
        : directResult.value;
  }

  console.log(
    `[wchan-swap] Selected route: ${best.route} (${best.direction} ${best.amountIn.toString()} → ${best.amountOut.toString()})`
  );
  return best;
}
