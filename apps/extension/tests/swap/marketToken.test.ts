import assert from "node:assert/strict";
import test from "node:test";
import { chartRoute } from "../../src/lib/chartRoute";
import { chartToken } from "../../src/chrome/provider/contentBridge/chartToken";
import { resolveChart } from "../../src/components/Swap/chartSwap";

const link = "0x514910771af9ca656af840dff83e8264ecf986ca";
const aero = "0x3f5bf3edac59d650d8fdf9657a71f2f904a3a4ee";
const gecko = new URL("https://www.coingecko.com/en/coins/chainlink");
const cmc = new URL("https://coinmarketcap.com/currencies/aerodrome-finance/");

test("CMC DEX resolves directly on the named chain without a content script", async () => {
  const chains = [1, 8453, 4663].map(chainId => ({ chainId, rpcUrl: "https://example.invalid" }));
  for (const [slug, address, chainId] of [
    ["ethereum", link, 1], ["base", aero, 8453], ["robinhood", "0x2e8c31162b855a2ffa90f6f8634643ad6f111e18", 4663],
  ] as const) {
    const tab = { id: 3, url: `https://dex.coinmarketcap.com/token/${slug}/${address}/?ref=trending` };
    const calls: unknown[] = [];
    const lookup = async (chain: { chainId: number }, token: string) => {
      calls.push([chain.chainId, token]);
      return undefined;
    };
    await resolveChart(tab, chains, () => true, lookup);
    await resolveChart(tab, chains.filter(c => c.chainId !== chainId), () => true, lookup);
    assert.deepEqual(calls, [[chainId, address]]);
  }
});

test("market sites only accept individual coin pages and supported DEX token paths", () => {
  for (const url of [gecko.href, cmc.href, "https://coinmarketcap.com/fr/currencies/chainlink/",
    "https://www.coingecko.com/zh-tw/coins/chainlink"]) assert.equal(chartRoute(url)?.pool, true);
  for (const url of [gecko.href + "/historical_data", cmc.href + "markets/", "https://dex.coinmarketcap.com/token/all/",
    "https://dex.coinmarketcap.com/token/avax/" + link, "https://dex.coinmarketcap.com/pair/base/" + aero,
    "https://coinmarketcap.com.example/currencies/link/"]) assert.equal(chartRoute(url), undefined);
});

test("CoinMarketCap ignores migration notices and rejects stale or conflicting explorer chips", () => {
  const chips = [new URL("https://basescan.org/token/" + aero)];
  let canonical = cmc;
  const doc = {
    querySelector: () => canonical,
    querySelectorAll: (selector: string) => selector === 'a[data-test="chip-explorer-link"]'
      ? chips : [new URL("https://basescan.org/token/0x940181a94a35a4569e4529a3cdfb74e38fd98631")],
  } as unknown as Document;
  assert.deepEqual(chartToken(doc, cmc), { address: aero, chainId: 8453 });
  canonical = new URL("https://coinmarketcap.com/currencies/chainlink/");
  assert.equal(chartToken(doc, cmc), undefined);
  canonical = cmc;
  chips.push(new URL("https://etherscan.io/token/" + link));
  assert.equal(chartToken(doc, cmc), undefined);
});

test("CoinGecko ties copy data and explorer links to the displayed network and shortened address", () => {
  const row = {
    textContent: "0x514...f986ca", attributes: [{ name: "data-clipboard-text", value: link }],
    querySelectorAll: () => [], getElementsByTagName: () => [],
  };
  const image = { alt: "Ethereum", parentElement: row };
  const doc = {
    querySelector: () => gecko,
    querySelectorAll: (selector: string) => selector.startsWith("img") ? [image] : [new URL("https://etherscan.io/token/" + link)],
  } as unknown as Document;
  assert.deepEqual(chartToken(doc, gecko), { chainId: 1, address: link });
  row.attributes.length = 0;
  assert.deepEqual(chartToken(doc, gecko), { chainId: 1, address: link });
  image.alt = "Base";
  assert.equal(chartToken(doc, gecko), undefined);
  row.attributes.push({ name: "data-address", value: aero });
  assert.equal(chartToken(doc, gecko), undefined);
  row.textContent = "0x3f5…a3a4ee";
  assert.deepEqual(chartToken(doc, gecko), { chainId: 8453, address: aero });
});
