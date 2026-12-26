import { marketToken } from "./marketToken";
import { chartRoute, chartSites, dexToolsChainId, tokenAddress } from "@/lib/chartRoute";

const tokenLinks = 'a[href*="/token/0x"]';

// GeckoTerminal labels rows in its Addresses table. DEX Screener groups
// the ticker, copy button, holders and explorer links in a compact row.
function rowMatches(link: Element, symbol: string, gecko: boolean) {
  if (gecko) {
    const cell = link.closest("tr")?.querySelector("td, th");
    return cell?.textContent?.trim().toLowerCase() === symbol;
  }
  let row = link.parentElement;
  for (let depth = 0; row && depth < 5; depth++, row = row.parentElement) {
    if (row.querySelectorAll(tokenLinks).length > 1) break;
    const label = row.textContent?.trim().toLowerCase() ?? "";
    if (label.length > 180) break;
    if (label.startsWith(symbol) && label.slice(symbol.length).trimStart().startsWith("0x")) return true;
    if (Array.from(row.querySelectorAll("span,div,strong")).some(el =>
      el.textContent?.trim().toLowerCase() === symbol)) return true;
  }
  return false;
}

const explorers = new Map([
  ["etherscan.io", 1], ["basescan.org", 8453], ["robinhoodchain.blockscout.com", 4663],
  ["bscscan.com", 56], ["arbiscan.io", 42161], ["polygonscan.com", 137],
  ["explorer.inkonchain.com", 57073],
  ["monadscan.com", 143], ["hyperevmscan.io", 999],
]);

// Pair URLs identify a pool and slug URLs have no address. Both render the
// active token in the header, separate from the trending and toolbar logos.
function dexToolsToken(doc: Document, route: NonNullable<ReturnType<typeof chartRoute>>) {
  let found: { address: string; chainId: number } | undefined;
  for (const image of doc.querySelectorAll<HTMLImageElement>(".pair-header__logo img")) {
    let src: URL;
    try { src = new URL(image.src); } catch { continue; }
    if (src.protocol !== "https:" || src.port || src.hostname.replace(/^www\./, "") !== chartSites.DEXTools) continue;
    const logo = /^\/resources\/tokens\/logos\/(?:\d+\/)?([\w-]+)\/(0x[\da-f]{40})\.(?:png|jpe?g|webp|gif|svg|avif)$/i.exec(src.pathname);
    if (!logo) continue;
    const chainId = dexToolsChainId(logo[1].toLowerCase());
    const address = tokenAddress(logo[2]);
    if (!chainId || !address || address === route.id || (route.chainId && chainId !== route.chainId)) return;
    if (found && (found.address !== address || found.chainId !== chainId)) return;
    found = { chainId, address };
  }
  return route.chainId ? found?.address : found;
}

export function chartToken(doc: Document, url: URL) {
  const route = chartRoute(url.href);
  if (!route?.pool) return;
  const host = url.hostname.replace(/^www\./, "");
  if (host === chartSites.DEXTools) return dexToolsToken(doc, route);
  if (host === chartSites.CoinGecko || host === chartSites.CoinMarketCap) {
    return marketToken(doc, host, route.id, explorers);
  }
  const symbol = doc.title.trim().match(/^\$?([^\s/$]+)(?:\s|\/)/)?.[1]?.toLowerCase();
  if (!symbol || symbol.length > 64) return;
  const labelled = new Set<string>();
  for (const link of doc.querySelectorAll<HTMLAnchorElement>(tokenLinks)) {
    if (explorers.get(link.hostname) !== route.chainId || link.protocol !== "https:") continue;
    const path = link.pathname.match(/^\/token\/(0x\w+)\/?$/);
    if (!path) continue;
    const address = tokenAddress(path[1]);
    if (address && address !== route.id && rowMatches(link, symbol, url.pathname.includes("/pools/"))) {
      labelled.add(address);
    }
  }
  if (labelled.size === 1) return [...labelled][0];
}
