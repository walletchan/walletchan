import { hasZeroSwapFee } from "../Swap/quotedFee";
import { useEffect, useState } from "react";
import { BUNGEE_NATIVE_TOKEN } from "@walletchan/shared/bungee";
import { NATIVE_TOKEN_ADDRESS } from "@/chrome/swapApi";
import { bridgeImpactQuote, getExecutableBridgeRoute } from "../Swap/bridgeRouteUtils";
import { to0xToken } from "../Swap/swapViewUtils";
import { amountIssue, assetKey, units, type InputAsset, type Output, type Price } from "./model";

async function price(item: InputAsset, output: Output, fromAddress: string): Promise<Price> {
  const { token, amount } = item;
  const sellAmount = units(amount, token.decimals).toString();
  const sellToken = to0xToken(token);
  if (token.chainId === output.chainId) {
    if (sellToken.toLowerCase() === output.address.toLowerCase()) {
      throw Error("Already the receive token");
    }
    const response = await chrome.runtime.sendMessage({
      type: "fetchSwapPrice", chainId: token.chainId, sellToken, buyToken: output.address,
      sellAmount, taker: fromAddress, slippageBps: output.slippageBps,
    });
    if (!response?.success || !response.data?.liquidityAvailable) throw Error("No swap route");
    return { buyAmount: response.data.buyAmount, indicative: response.data, zeroWalletFee: hasZeroSwapFee(response.data) };
  }
  const response = await chrome.runtime.sendMessage({
    type: "fetchBridgeQuote", userAddress: fromAddress, receiverAddress: fromAddress,
    originChainId: token.chainId, destinationChainId: output.chainId,
    inputToken: token.contractAddress === "native" ? BUNGEE_NATIVE_TOKEN : sellToken,
    outputToken: output.address.toLowerCase() === NATIVE_TOKEN_ADDRESS.toLowerCase()
      ? BUNGEE_NATIVE_TOKEN : output.address,
    inputAmount: sellAmount, slippage: output.slippageBps / 100,
  });
  const route = response?.success && getExecutableBridgeRoute(response.data);
  if (!route?.output?.amount) throw Error("No bridge route");
  return { buyAmount: route.output.amount, indicative: bridgeImpactQuote(response.data, route), zeroWalletFee: response.data.feeBps === "0" };
}

type Result = { price?: Price; error?: string };
export function usePrices(items: InputAsset[], output: Output | null, fromAddress: string, enabled: boolean, rank?: number) {
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<{ key: string; results: Record<string, Result> }>({ key: "", results: {} });
  const key = JSON.stringify([items.map(({ token, amount }) => [assetKey(token), token.decimals, amount]),
    output, fromAddress, enabled, rank, revision]);
  // Clear synchronously so returning from the picker/review cannot reuse an old route.
  if (state.key !== key) setState({ key, results: {} });
  useEffect(() => {
    if (!enabled || !output) return;
    let cancelled = false;
    const queue = items.filter((item) => !amountIssue(item));
    const worker = async () => {
      while (!cancelled && queue.length) {
        const item = queue.shift()!;
        let result: Result;
        try {
          const value = await price(item, output, fromAddress);
          if (!/^\d+$/.test(value.buyAmount) || BigInt(value.buyAmount) === 0n) throw Error("No output");
          result = { price: value };
        } catch (error) {
          result = { error: error instanceof Error ? error.message : "Route unavailable" };
        }
        if (!cancelled) setState((old) => ({ key, results: {
          ...(old.key === key ? old.results : {}), [assetKey(item.token)]: result,
        } }));
      }
    };
    const timer = setTimeout(() => {
      for (let i = 0; i < 3; i++) void worker();
    }, 450);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [key, items, output, fromAddress, enabled]);
  const results = state.key === key ? state.results : {};
  const prices = items.flatMap(({ token }) => results[assetKey(token)]?.price ?? []);
  const loading = !!output && enabled && items.some((item) => !amountIssue(item) && !results[assetKey(item.token)]);
  return { results, prices, key, loading, retry: () => setRevision((count) => count + 1) };
}
