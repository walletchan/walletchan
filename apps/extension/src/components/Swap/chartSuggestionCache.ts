import { sha256, toBytes } from "viem";
import type { ChartBuy } from "./chartSwap";

export type ChartSuggestion = { chainId: number; buy: ChartBuy };
const key = "lastChartSuggestion";

// Use only native session memory. Never retain raw page URLs or RPC credentials.
export function chartSuggestionCache(
  tab: { id: number; url: string },
  address: string,
  chains: { chainId: number; rpcUrl: string }[],
) {
  const storage = chrome.storage?.session;
  if (!storage || !chains.length) return;
  const identity = sha256(toBytes(JSON.stringify([
    tab.id, tab.url, address, chains.map(c => [c.chainId, c.rpcUrl]),
  ])));
  return {
    async read(): Promise<ChartSuggestion | undefined> {
      const item = (await storage.get(key))[key];
      if (item?.identity !== identity || !chains.some(c => c.chainId === item.chainId)) return;
      const { buy, chainId } = item;
      if (buy?.address !== address || typeof buy.symbol !== "string" || !buy.symbol ||
          typeof buy.name !== "string" || !Number.isInteger(buy.decimals) ||
          buy.decimals < 0 || buy.decimals > 255 ||
          (buy.logoURI !== undefined && typeof buy.logoURI !== "string")) return;
      return { chainId, buy };
    },
    async write(result: ChartSuggestion | undefined) {
      if (!result) {
        if ((await storage.get(key))[key]?.identity === identity) await storage.remove(key);
        return;
      }
      const { address, symbol, name, decimals, logoURI } = result.buy;
      await storage.set({ [key]: {
        identity, chainId: result.chainId,
        buy: { address, symbol, name, decimals, logoURI },
      } });
    },
  };
}
