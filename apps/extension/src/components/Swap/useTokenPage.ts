import { startTransition, useEffect, useMemo, useState } from "react";
import { TOKEN_PICKER_PAGE_SIZE as SIZE } from "@/chrome/portfolio/consumerPolicy";
import type { TokenPage, TokenSearch } from "@/chrome/swap/tokenSearch";
import { SWAP_SUPPORTED_CHAIN_IDS } from "@/constants/chainRegistry";

const EMPTY: TokenPage = { rows: [], popular: [], more: false };

/** Lead unfiltered catalogs with familiar symbols, after wallet holdings. */
export const POPULAR_PER_CHAIN: Record<number, string[]> = {
  1: ["ETH", "USDC", "USDT", "WBTC", "WETH"],
  42161: ["ETH", "USDC", "USDT", "WETH"],
  8453: ["ETH", "WCHAN", "USDC", "USDT", "WBTC"],
  56: ["BNB", "USDC", "USDT", "WBTC", "WETH"],
  137: ["POL", "USDC", "WETH"],
  130: ["ETH", "USDC", "WBTC", "WETH"],
};

interface PageOptions {
  open: boolean;
  chainId: number;
  term: string;
  localCount: number;
  exclude: string[];
  popular?: string[];
  searchOnly?: boolean;
}

/** Holdings and provider results precede the background catalog on each page. */
export function useTokenPage({
  open, chainId, term, localCount, exclude, popular, searchOnly = false,
}: PageOptions) {
  const scope = JSON.stringify([open, chainId, term]);
  const [position, setPosition] = useState({ scope, offset: 0 });
  if (position.scope !== scope) setPosition({ scope, offset: 0 });
  const offset = position.scope === scope ? position.offset : 0;
  const enabled = open && SWAP_SUPPORTED_CHAIN_IDS.has(chainId) && (!searchOnly || !!term);
  const request = useMemo(() => {
    if (!enabled) return null;
    const query: TokenSearch = {
      term,
      exclude,
      popular: term ? [] : popular ?? [],
      offset: Math.max(0, offset - localCount),
      limit: Math.min(SIZE, Math.max(0, offset + SIZE - localCount)),
    };
    return { type: "fetchSwapTokenList", chainId, query };
  }, [enabled, chainId, term, exclude, popular, offset, localCount]);
  const [result, setResult] = useState<{ request: typeof request; page: TokenPage }>();
  useEffect(() => {
    if (!request) return;
    let cancelled = false;
    chrome.runtime.sendMessage(request, (response) => {
      const page = !chrome.runtime.lastError && response?.success && Array.isArray(response.data?.rows)
        ? response.data as TokenPage : EMPTY;
      if (!cancelled) startTransition(() => setResult({ request, page }));
    });
    return () => { cancelled = true; };
  }, [request]);

  const page = result && result.request === request ? result.page : EMPTY;
  return {
    ...page,
    loading: enabled && result?.request !== request,
    offset,
    end: offset + SIZE,
    navigation: {
      previous: offset > 0,
      next: localCount > offset + SIZE || page.more,
      change: (direction: -1 | 1) => setPosition({ scope, offset: Math.max(0, offset + SIZE * direction) }),
    },
  };
}
