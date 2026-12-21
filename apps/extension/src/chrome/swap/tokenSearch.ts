import { TOKEN_PICKER_PAGE_SIZE } from "../portfolio/consumerPolicy";
import type { TokenListEntry } from "./types";

export interface TokenSearch {
  term: string;
  exclude: string[];
  offset: number;
  limit: number;
  popular: string[];
}

export interface TokenPage {
  rows: TokenListEntry[];
  popular: TokenListEntry[];
  more: boolean;
}

export function indexTokens(tokens: TokenListEntry[]) {
  const symbols = new Map<string, TokenListEntry>();
  const entries = tokens.map((token) => {
    const symbol = token.symbol.toLowerCase();
    if (!symbols.has(symbol)) symbols.set(symbol, token);
    return { token, symbol, name: token.name.toLowerCase(), address: token.address.toLowerCase() };
  });
  entries.sort((a, b) => a.token.symbol.localeCompare(b.token.symbol));
  return { entries, symbols };
}

export function searchTokens(index: ReturnType<typeof indexTokens>, query: TokenSearch): TokenPage {
  const { term, offset, limit, exclude, popular } = query;
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isInteger(limit) ||
      limit < 0 || limit > TOKEN_PICKER_PAGE_SIZE || popular.length > 10) {
    throw new Error("Invalid token page");
  }
  const skipped = new Set(exclude);
  const page: TokenPage = { rows: [], popular: [], more: false };
  for (const symbol of popular) {
    const token = index.symbols.get(symbol.toLowerCase());
    if (token) page.popular.push(token);
  }
  let matched = 0;
  // Put quick picks inside the same bounded page, once per contract.
  // Keep the cached alphabetical index intact for other searches.
  if (!term) {
    for (const token of page.popular) {
      const address = token.address.toLowerCase();
      if (skipped.has(address)) continue;
      skipped.add(address);
      if (matched++ < offset) continue;
      if (page.rows.length === limit) return { ...page, more: true };
      page.rows.push(token);
    }
  }
  // Exact symbols first, then substring matches in alphabetical order.
  for (const exact of term ? [true, false] : [false]) {
    for (const entry of index.entries) {
      if (term && (exact !== (entry.symbol === term) ||
          (!exact && !entry.symbol.includes(term) && !entry.name.includes(term) &&
            !entry.address.includes(term)))) continue;
      if (skipped.has(entry.address) || matched++ < offset) continue;
      if (page.rows.length === limit) {
        page.more = true;
        return page;
      }
      page.rows.push(entry.token);
    }
  }
  return page;
}

// Retain only the most recently requested chain. Concurrent keystrokes share
// the same pending storage read, validation and sort.
export function createTokenSearch(load: (chainId: number) => Promise<TokenListEntry[]>) {
  let current: { chainId: number; expires: number; index: Promise<ReturnType<typeof indexTokens>> } | undefined;
  return async (chainId: number, query: TokenSearch) => {
    if (!current || current.chainId !== chainId || current.expires <= Date.now()) {
      const index = load(chainId).then(indexTokens);
      current = { chainId, expires: Date.now() + 60_000, index };
      index.catch(() => {
        if (current?.index === index) current = undefined;
      });
    }
    return searchTokens(await current.index, query);
  };
}
