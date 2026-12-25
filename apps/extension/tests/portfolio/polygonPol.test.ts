import assert from "node:assert/strict";
import test from "node:test";
import { normalizePolygonPol } from "@walletchan/shared/polygonPol";
import { decodePortfolioResponse } from "../../src/chrome/portfolio/responsePolicy";
import { PORTFOLIO_HOLDINGS_CACHE_VERSION, readPortfolioHoldingsCacheStore } from "../../src/chrome/portfolio/holdingsCachePolicy";
import { mergePinnedTokens } from "../../src/chrome/swap/tokenListPolicy";
import { mergePinnedBridgeTokens } from "../../src/chrome/bridge/catalogCache";
import { fetchTokenInfo } from "../../src/chrome/swap/tokenInfo";
import { addCustomToken, getCustomTokens } from "../../src/chrome/tokens/customTokenStorage";
import { getRecentReceivedTokens, addReceivedToken } from "../../src/chrome/portfolio/recentTokens";
import { createChromeStorageHarness } from "../helpers/chromeStorageHarness";

const system = "0x0000000000000000000000000000000000001010";
const wrapped = "0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270";
const native = { chainId: 137, contractAddress: "native", symbol: "POL", name: "Polygon", logoUrl: "https://example.com/pol.png",
  decimals: 18, balance: "5", balanceFormatted: "5", priceUsd: 1, valueUsd: 5 };
const alias = { ...native, contractAddress: system, valueUsd: 6 };
const other = { ...native, contractAddress: wrapped };

test("native POL wins before portfolio totals, truncation and legacy cache reads", () => {
  for (const tokens of [[native, alias, other], [alias, native, other]]) {
    const payload = { tokens, tokenCount: 3, totalValueUsd: 16, defiPositions: [] };
    const normalized = normalizePolygonPol(tokens);
    assert.deepEqual(normalized.tokens, [native, other]);
    const result = decodePortfolioResponse(payload);
    assert.deepEqual(result.tokens, [native, other]);
    assert.equal(result.totalValueUsd, 10);
    assert.equal(result.tokenCount, 2);
    assert.equal(result.omittedTokenCount, 0);
    assert.equal(result.truncated, false);
    const cache = readPortfolioHoldingsCacheStore({version: PORTFOLIO_HOLDINGS_CACHE_VERSION,
      entries: { wallet: {...payload, timestamp: Date.now()} }});
    assert.deepEqual(cache.entries.wallet.tokens, result.tokens);
    assert.equal(cache.entries.wallet.totalValueUsd, 10);
  }
});

test("alias-only balances become native, without matching by ticker or other chain", () => {
  const differentChain = { ...alias, chainId: 1 };
  const result = decodePortfolioResponse({tokens:[alias, differentChain], totalValueUsd:12, defiPositions:[]});
  assert.equal(result.tokens[0].contractAddress, "native");
  assert.equal(result.tokens[0].balance, alias.balance);
  assert.equal(result.tokens[1].contractAddress, system);
  assert.equal(result.totalValueUsd, 12);
});

test("Send, Swap and Bridge catalogs exclude the POL mirror and keep WPOL", async () => {
  const entries = [system, wrapped].map(address => ({address, symbol:"POL", name:"POL", decimals:18, logoURI:""}));
  for (const merge of [mergePinnedTokens, mergePinnedBridgeTokens]) {
    assert.deepEqual(merge(137, entries), [entries[1]]);
    assert.deepEqual(merge(1, entries), entries);
  }
  assert.equal((await fetchTokenInfo(system,137))?.symbol,"POL");
});

test("recent transfers and custom entries cannot reintroduce the mirror", async t => {
  const storage = createChromeStorageHarness({local:{customTokens:[alias,other]}});
  t.after(() => storage.restore());
  assert.deepEqual(await getCustomTokens(), [other]);
  await assert.rejects(addCustomToken(alias), /native token/);
  await addReceivedToken(137, system);
  await addReceivedToken(137, wrapped);
  assert.deepEqual((await getRecentReceivedTokens()).map(t=>t.contractAddress), [wrapped]);
});
