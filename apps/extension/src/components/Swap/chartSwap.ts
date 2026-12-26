import { createPublicClient, erc20Abi, type Address } from "viem";
import { secureHttpTransport } from "@/chrome/network/rpcClient";
import type { TokenListEntry } from "@/chrome/swap/types";
import type { ResolvedChain } from "@/lib/chains";
import { chartChainIds, chartFallbackGroups, chartRoute, tokenAddress } from "@/lib/chartRoute";
import { chartSuggestionCache, type ChartSuggestion } from "./chartSuggestionCache";

type Chain = Pick<ResolvedChain, "chainId" | "rpcUrl">;
export type ChartBuy = Omit<TokenListEntry, "logoURI"> & { logoURI?: string };

function searchCatalog(chainId: number, address: Address) {
  const catalog = chrome.runtime.sendMessage({
    type: "fetchSwapTokenList", chainId,
    query: { term: address, exclude: [], popular: [], offset: 0, limit: 1 },
  }).catch(() => null);
  // A cold catalog refresh can take seconds. Let RPC metadata take over.
  return Promise.race([catalog, new Promise<null>(resolve => setTimeout(() => resolve(null), 350))]);
}

export async function lookupToken(
  { chainId, rpcUrl }: Chain, address: Address, knownChain = false,
): Promise<ChartBuy | undefined> {
  const client = createPublicClient({ transport: secureHttpTransport(rpcUrl, { timeout: 3500, retryCount: 0 }) });
  // Overlap the catalog deadline with getCode only on an identified network.
  const pending = knownChain ? searchCatalog(chainId, address) : undefined;
  const code = await client.getCode({ address });
  if (!code || code === "0x") return;
  const response = await (pending ?? searchCatalog(chainId, address));
  const listed: TokenListEntry | undefined = response?.data?.rows?.[0];
  if (listed?.address.toLowerCase() === address) return { ...listed, address };
  const [symbol, decimals] = await Promise.all([
    client.readContract({ address, abi: erc20Abi, functionName: "symbol" }),
    client.readContract({ address, abi: erc20Abi, functionName: "decimals" }),
  ]);
  if (!symbol.trim() || symbol.length > 64 || /[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/.test(symbol)) return;
  return { address, symbol, decimals, name: symbol };
}

export async function resolveChart(
  tab: { id: number; url: string }, chains: Chain[], current: () => boolean,
  lookup = lookupToken,
  onCached?: (suggestion: ChartSuggestion) => void,
) {
  const route = chartRoute(tab.url);
  if (!route) return;
  const knownChain = route.chainId !== undefined || route.pool;
  let eligible = chains.filter(c => chartChainIds.includes(c.chainId) &&
    (!route.chainId || route.chainId === c.chainId));
  if (!eligible.length) return;
  let address = tokenAddress(route.id);
  if (route.pool) {
    // Give a client-rendered details panel a short window to mount.
    for (const delay of [0, 300, 900]) {
      if (delay) await new Promise(resolve => setTimeout(resolve, delay));
      if (!current()) return;
      const result = await chrome.tabs.sendMessage(tab.id,
        { type: "readChartToken", url: tab.url }, { frameId: 0 });
      address = tokenAddress(route.chainId ? result : result?.address);
      if (address && (!route.chainId || address !== route.id)) {
        if (!route.chainId) eligible = eligible.filter(chain => chain.chainId === result.chainId);
        break;
      }
      address = undefined;
    }
  }
  const groups = knownChain ? [eligible] : chartFallbackGroups.map(ids =>
    eligible.filter(chain => ids.includes(chain.chainId)));
  if (!address || !groups.some(group => group.length) || !current()) return;
  const contract = address;
  // Never skip chart identification or live verification. A slow session read
  // cannot replace a fresh result or resurrect a previous tab's suggestion.
  const cache = onCached && chartSuggestionCache(tab, contract, groups.flat());
  let settled = false;
  if (cache) void cache.read().then(hit => {
    if (hit && !settled && current()) onCached?.(hit);
  }).catch(() => {});
  let result: ChartSuggestion | undefined;
  for (const group of groups) {
    if (!group.length) continue;
    const results = await Promise.all(group.map(async chain => {
      const buy = await lookup(chain, contract, knownChain).catch(() => undefined);
      if (buy) return { chainId: chain.chainId, buy };
    }));
    if (!current()) return;
    const matches = results.filter(Boolean);
    if (!matches.length) continue;
    // A conflict in a higher-priority group cannot be resolved by a lower one.
    if (matches.length === 1) result = matches[0];
    break;
  }
  settled = true;
  void cache?.write(result).catch(() => {});
  return result;
}
