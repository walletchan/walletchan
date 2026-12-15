import assert from "node:assert/strict";
import test from "node:test";
import type { PortfolioToken } from "../../src/chrome/portfolio/api";
import { finalizePortfolioTokens } from "../../src/chrome/portfolio/catalogTransforms";
import { fromStoredHoldingsSnapshot } from "../../src/components/Portfolio/Holdings/cache";

const eth: PortfolioToken = {
  symbol: "ETH",
  name: "Ether",
  contractAddress: "native",
  chainId: 8453,
  decimals: 18,
  balance: "1",
  balanceFormatted: "1",
  priceUsd: 1000,
  valueUsd: 1000,
  logoUrl: "https://example.org/ethereum.svg",
};
const pol = {
  ...eth,
  symbol: "POL",
  chainId: 137,
  contractAddress: "0x0000000000000000000000000000000000000000",
  logoUrl: "https://example.org/polygon.png",
};
const erc20 = { ...eth, contractAddress: "0x1111111111111111111111111111111111111111" };

function checkLogos(tokens: PortfolioToken[]) {
  assert.equal(tokens[0].logoUrl, "/chainIcons/ethereum.svg");
  assert.equal(tokens[1].logoUrl, "/chainIcons/polygon.svg");
  assert.deepEqual(tokens[2], erc20);
}

test("native assets prefer bundled currency icons while ERC-20s keep provider logos", () => {
  checkLogos(finalizePortfolioTokens([eth, pol, erc20], new Set(), {}).visibleTokens);
});

test("custom natives without a bundled icon retain the provider logo", () => {
  const custom = { ...pol, chainId: 999999999, symbol: "XYZ" };
  const result = finalizePortfolioTokens([custom], new Set(), {
    Example: {
      chainId: custom.chainId,
      rpcUrl: "https://example.org",
      isCustom: true,
      nativeCurrency: { name: "Example", symbol: "XYZ", decimals: 18 },
    },
  });
  assert.deepEqual(result.visibleTokens, [custom]);
});

test("cached holdings also prefer bundled icons before a refresh", () => {
  const snapshot = fromStoredHoldingsSnapshot({
    tokens: [eth, pol, erc20],
    defiPositions: [],
    totalValueUsd: 3000,
    omittedTokenCount: 0,
    omittedTokenValueUsd: 0,
    omittedTokenValueUsdByChain: {},
    customTokenKeys: [],
    allTokenKeys: [],
    hiddenTokenKeys: [],
    onchainFetchedTokenKeys: [],
    rpcIssueChainIds: [],
    apiUnavailable: false,
    timestamp: Date.now(),
  });
  checkLogos(snapshot.tokens);
});
