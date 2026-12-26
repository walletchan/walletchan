export const chartSites = {
  "Birdeye": "birdeyeterminal.com",
  "CoinGecko": "coingecko.com",
  "CoinMarketCap": "coinmarketcap.com",
  "CMC DEX": "dex.coinmarketcap.com",
  "DEX Screener": "dexscreener.com",
  "DEXTools": "dextools.io",
  "Fomo": "fomo.family",
  "GeckoTerminal": "geckoterminal.com",
  "GMGN": "gmgn.ai",
  "Uniswap": "app.uniswap.org",
} as const;

export const chartChainIds = [1, 8453, 4663, 56, 42161, 137, 57073, 143, 999];

// For URLs without a chain, run one parallel group at a time.
export const chartFallbackGroups = [
  [1, 8453, 4663, 56],
  [42161, 999, 143, 57073, 137],
];

const chains = new Map([
  ...chartChainIds.map(id => [String(id), id] as const),
  ["eth", 1], ["ethereum", 1], ["base", 8453],
  ["robinhood", 4663], ["robinhood-chain", 4663], ["robinhoodchain", 4663],
  ["bsc", 56], ["bnb", 56], ["bnb-chain", 56], ["binance-smart-chain", 56],
  ["arb", 42161], ["arbitrum", 42161], ["arbitrum-one", 42161],
  ["polygon", 137], ["polygon_pos", 137], ["polygon-pos", 137], ["matic", 137],
  ["ink", 57073], ["monad", 143], ["hyperevm", 999], ["hyper-evm", 999],
]);

export function dexToolsChainId(slug: string) {
  return chains.get(slug === "ether" ? "ethereum" : slug);
}

export function tokenAddress(value: string) {
  return /^0x[\da-f]{40}$/i.test(value) && !/^0x(0{40}|e{40})$/i.test(value)
    ? value.toLowerCase() as `0x${string}` : undefined;
}

function route(id: string | undefined, slug?: string | null, pool = false) {
  if (!id) return;
  const chainId = slug == null ? undefined : chains.get(slug.toLowerCase());
  if (slug != null && !chainId) return;
  if (!tokenAddress(id) && !(pool && chainId && /^0x[\da-f]{64}$/i.test(id))) return;
  return { chainId, id: id.toLowerCase(), pool };
}

export function chartRoute(raw: string) {
  let url: URL;
  try { url = new URL(raw); } catch { return; }
  if (url.protocol !== "https:" || url.port) return;
  const host = url.hostname.replace(/^www\./, "");
  const path = url.pathname.toLowerCase().replace(/\/$/, "");
  const query = url.searchParams;
  let match;
  let pool = false;
  switch (host) {
    case "birdeye.so":
    case chartSites.Birdeye: {
      const token = /^\/(?:([\w-]+)\/)?token\/(0x\w+)$/.exec(path);
      if (!token || query.getAll("chain").length > 1) return;
      const chain = query.get("chain")?.toLowerCase();
      if (token[1] && chain && chains.get(token[1]) !== chains.get(chain)) return;
      return route(token[2], token[1] ?? chain);
    }
    case chartSites["CMC DEX"]:
      match = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?token\/([\w-]+)\/(0x\w+)$/.exec(path);
      break;
    case chartSites.CoinGecko:
    case chartSites.CoinMarketCap: {
      const slug = (host === chartSites.CoinGecko
        ? /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?coins\/([\w-]+)$/
        : /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?currencies\/([\w-]+)$/).exec(path)?.[1];
      if (slug) return { id: slug, chainId: undefined, pool: true };
      return;
    }
    case chartSites.DEXTools: {
      const slug = /^\/app\/(?:[a-z]{2}\/)?token\/([\w-]+)$/.exec(path)?.[1];
      if (slug) return { id: slug, chainId: undefined, pool: true };
      const pair = /^\/app\/(?:[a-z]{2}\/)?([\w-]+)\/pair-explorer\/(0x\w+)$/.exec(path);
      if (!pair) return;
      const chainId = dexToolsChainId(pair[1]);
      return chainId ? route(pair[2], String(chainId), true) : undefined;
    }
    case chartSites["Fomo"]:
    case "app.fomo.family":
      match = /^\/tokens?\/(?:(\w+)\/)?(0x\w+)$/.exec(path);
      break;
    case chartSites["GMGN"]:
      match = /^\/(?:[a-z]{2}\/)?([\w-]+)\/token\/(?:[\w-]+_)?(0x\w+)$/.exec(path);
      break;
    case chartSites["DEX Screener"]:
      pool = true;
      match = /^\/([\w-]+)\/(0x\w+)$/.exec(path);
      break;
    case chartSites["GeckoTerminal"]:
      pool = path.includes("/pools/");
      match = /^\/(?:[a-z]{2}\/)?([\w-]+)\/(?:tokens|pools)\/(0x\w+)$/.exec(path);
      break;
    case chartSites["Uniswap"]:
      match = /^\/explore\/tokens\/([\w-]+)\/(0x\w+)$/.exec(path);
      break;
    default: return;
  }
  return route(match?.[2], match?.[1], pool);
}
