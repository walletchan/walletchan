import {
  SWAP_API_BASE,
  SWAP_CATALOG_RESPONSE_MAX_BYTES,
  SWAP_REQUEST_TIMEOUT_MS,
  TOKEN_LIST_CACHE_TTL_MS,
} from "./constants";
import { mergePinnedTokens } from "./tokenListPolicy";
import { decodeSwapTokenList } from "./tokenListCodec";
import { fetchSwapJson } from "./transport";
import type { TokenListEntry } from "./types";

interface CachedTokenList {
  tokens: unknown;
  complete?: boolean;
  fetchedAt: number;
}

export function tokenListCacheKey(chainId: number): string {
  return `swapTokenList:${chainId}`;
}

export async function getCachedTokenList(
  chainId: number,
): Promise<TokenListEntry[]> {
  const key = tokenListCacheKey(chainId);
  const stored = await chrome.storage.local.get(key);
  const cached = stored[key] as CachedTokenList | undefined;
  // Released clients persisted only the first 2,000 entries.
  const truncated = !cached?.complete && Array.isArray(cached?.tokens) && cached.tokens.length === 2_000;
  if (cached && !truncated && Date.now() - cached.fetchedAt < TOKEN_LIST_CACHE_TTL_MS) {
    return mergePinnedTokens(chainId, decodeSwapTokenList(cached.tokens));
  }

  try {
    const { response, data } = await fetchSwapJson<{
      tokens?: unknown;
    }>(`${SWAP_API_BASE}/token-list?chainId=${chainId}`, {
      timeoutMs: SWAP_REQUEST_TIMEOUT_MS,
      maxBytes: SWAP_CATALOG_RESPONSE_MAX_BYTES,
    });
    if (!response.ok || !Array.isArray(data.tokens)) {
      return mergePinnedTokens(chainId, decodeSwapTokenList(cached?.tokens));
    }
    const tokens = decodeSwapTokenList(data.tokens);
    try {
      await chrome.storage.local.set({
        [key]: { tokens, complete: true, fetchedAt: Date.now() } satisfies CachedTokenList,
      });
    } catch {
      // Cache writes are best-effort; return the fetched list anyway.
    }
    return mergePinnedTokens(chainId, tokens);
  } catch {
    return mergePinnedTokens(chainId, decodeSwapTokenList(cached?.tokens));
  }
}
