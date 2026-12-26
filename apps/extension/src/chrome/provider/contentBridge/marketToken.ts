import { chartRoute, chartSites, tokenAddress } from "@/lib/chartRoute";

const networks = new Map([
  ["ethereum", 1], ["base", 8453], ["robinhood", 4663], ["robinhood chain", 4663],
  ["bnb smart chain", 56], ["bnb smart chain (bsc)", 56], ["bnb chain", 56],
  ["arbitrum", 42161], ["arbitrum one", 42161], ["polygon", 137], ["polygon pos", 137],
  ["ink", 57073], ["monad", 143], ["hyperevm", 999],
]);
const networkIcons = [...networks.keys()].map(name => `img[alt="${name}" i]`).join(",");

// Match the abbreviated address next to the network icon. Copy buttons and
// explorer links can contain the full address even when the label is clipped.
function geckoContract(doc: Document, explorers: ReadonlyMap<string, number>) {
  for (const icon of doc.querySelectorAll<HTMLImageElement>(networkIcons)) {
    const chainId = networks.get(icon.alt.toLowerCase());
    if (!chainId) continue;
    let row = icon.parentElement;
    for (let depth = 0; row && depth < 6; depth++, row = row.parentElement) {
      const label = row.textContent ?? "";
      if (label.length > 300) break;
      const parts = label.toLowerCase().match(/0x[\da-f]{3,10}(?:\.{3}|…)[\da-f]{4,10}/g);
      if (!parts) continue;
      if (parts.length !== 1) break;
      const [prefix, suffix] = parts[0].split(/\.{3}|…/);
      const matches = new Set<string>();
      function collect(value: string) {
        const address = tokenAddress(value);
        if (address?.startsWith(prefix) && address.endsWith(suffix)) matches.add(address);
      }
      if (row.getElementsByTagName("*").length > 100) break;
      for (const element of [row, ...row.querySelectorAll("*")]) {
        for (const attr of element.attributes) {
          if (attr.name.startsWith("data-") || attr.name === "title") {
            for (const match of attr.value.matchAll(/0x[\da-f]{40}(?![\da-f])/gi)) collect(match[0]);
          }
        }
      }
      for (const link of doc.querySelectorAll<HTMLAnchorElement>('a[href*="/token/0x"],a[href*="/address/0x"]')) {
        if (link.protocol === "https:" && explorers.get(link.hostname) === chainId) collect(link.pathname.split("/")[2]);
      }
      if (matches.size > 1) return;
      if (matches.size === 1) return { chainId, address: [...matches][0] };
    }
  }
}

export function marketToken(doc: Document, host: string, slug: string, explorers: ReadonlyMap<string, number>) {
  const canonical = doc.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (canonical) {
    let url: URL;
    try { url = new URL(canonical.href); } catch { return; }
    if (url.hostname.replace(/^www\./, "") !== host || chartRoute(url.href)?.id !== slug) return;
  }
  if (host === chartSites.CoinGecko) return geckoContract(doc, explorers);

  // Migration notices and other articles may still link to obsolete contracts.
  let found: { chainId: number; address: string } | undefined;
  for (const link of doc.querySelectorAll<HTMLAnchorElement>('a[data-test="chip-explorer-link"]')) {
    const chainId = explorers.get(link.hostname);
    if (!chainId || link.protocol !== "https:") continue;
    const address = tokenAddress(/^\/(?:token|address)\/(0x\w+)\/?$/.exec(link.pathname)?.[1] ?? "");
    if (!address) continue;
    if (found && (found.chainId !== chainId || found.address !== address)) return;
    found = { chainId, address };
  }
  return found;
}
