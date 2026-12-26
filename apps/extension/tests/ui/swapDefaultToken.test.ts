import assert from "node:assert/strict";
import test from "node:test";
import type { PortfolioToken } from "../../src/chrome/portfolio/api";
import { NATIVE_TOKEN_ADDRESS } from "../../src/chrome/swapApi";
import {
  findNativeTokenForChain,
  matchesSwapAsset,
  pickDefaultSwapSellToken,
  resolveInitialSwapChainId,
  formatOutputAmount,
} from "../../src/components/Swap/swapViewUtils";

const token = (
  symbol: string,
  chainId: number,
  valueUsd: number,
  balance = "1",
): PortfolioToken => ({
  symbol,
  name: symbol,
  contractAddress: symbol === "ETH" ? "native" : `0x${symbol.padEnd(40, "0")}`,
  chainId,
  decimals: 18,
  balance,
  balanceFormatted: balance,
  priceUsd: valueUsd,
  valueUsd,
});

test("moving a swap token requires the same chain and contract, regardless of address case", () => {
  const address = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
  const usdc = { ...token("USDC", 8453, 5), contractAddress: address };
  assert.equal(matchesSwapAsset(usdc, 8453, address.toLowerCase()), true);
  assert.equal(matchesSwapAsset(usdc, 1, address), false);
  assert.equal(matchesSwapAsset({ ...usdc, contractAddress: "0x" + "1".repeat(40) }, 8453, address), false);
  assert.equal(matchesSwapAsset(null, 8453, address), false);
  assert.equal(matchesSwapAsset(usdc, 8453, ""), false);
});

test("the native token can move between fields but remains valid on both sides of a bridge", () => {
  const eth = token("ETH", 8453, 5);
  assert.equal(matchesSwapAsset(eth, 8453, NATIVE_TOKEN_ADDRESS), true);
  assert.equal(matchesSwapAsset(eth, 1, NATIVE_TOKEN_ADDRESS), false);
});

test("cached swap default chooses the highest-value funded supported token", () => {
  const selected = pickDefaultSwapSellToken([
    token("ETH", 1, 20),
    token("USDC", 8453, 75),
    token("NOPE", 999_999, 500),
    token("ZERO", 8453, 0, "0"),
  ]);

  assert.equal(selected?.symbol, "USDC");
  assert.equal(pickDefaultSwapSellToken([token("ZERO", 8453, 0, "0")]), null);
});

test("cached swap default can be constrained to a newly selected network", () => {
  const selected = pickDefaultSwapSellToken(
    [token("ETH", 1, 20), token("USDC", 8453, 75)],
    1,
  );

  assert.equal(selected?.symbol, "ETH");
});

test("cached swap default stays on a selectable Safe deployment", () => {
  const selected = pickDefaultSwapSellToken(
    [token("ETH", 1, 20), token("USDC", 8453, 75)],
    undefined,
    new Set([1]),
  );

  assert.equal(selected?.symbol, "ETH");
});

test("swap initialization keeps supported explicit assets and chain fallbacks", () => {
  const ethereum = token("ETH", 1, 20);
  assert.equal(resolveInitialSwapChainId(8453, ethereum), 1);
  assert.equal(resolveInitialSwapChainId(8453), 8453);
  assert.equal(resolveInitialSwapChainId(999_999), 1);
});

test("source native lookup stays pinned to the selected chain", () => {
  const ethereum = token("ETH", 1, 20);
  const base = { ...token("ETH", 8453, 30), name: "Base ETH" };
  assert.equal(findNativeTokenForChain([ethereum, base], 8453), base);
});

test("Bunker swap starts on its deployed chain even when that network has no swap support", () => {
  for (const chainId of [8453, 42161, 11155111, 999_999]) {
    assert.equal(resolveInitialSwapChainId(1, undefined, chainId), chainId);
  }
});

test("Swap takes the highest-value holding on the first funded pin", () => {
  const holdings = [
    token("ETH", 1, 1000), token("USDC", 8453, 5),
    token("ETH", 42161, 200), token("DAI", 8453, 15),
  ];
  assert.equal(pickDefaultSwapSellToken(holdings, undefined, undefined, [8453, 42161]), holdings[3]);
  assert.equal(pickDefaultSwapSellToken(holdings, undefined, undefined, [42161, 8453]), holdings[2]);
});

test("Swap skips ineligible, missing and empty pins before falling back to portfolio value", () => {
  const holdings = [
    token("ETH", 1, 100), token("ETH", 10, 0, "0"), token("ETH", 42161, 500),
    token("USDC", 8453, 20), token("NOPE", 999999, 900),
  ];
  const eligible = new Set([1, 10, 8453, 999999]);
  const pins = [42161, 999999, 137, 10];
  assert.equal(pickDefaultSwapSellToken(holdings, undefined, eligible, [...pins, 8453]), holdings[3]);
  assert.equal(pickDefaultSwapSellToken(holdings, undefined, eligible, pins), holdings[0]);
  assert.equal(pickDefaultSwapSellToken(holdings, 1, eligible, [8453]), holdings[0]);
});

test("receive estimates group whole digits without losing fractional precision", () => {
  assert.equal(formatOutputAmount("1234567056288", 6), "1,234,567.056288");
  assert.equal(formatOutputAmount("1000", 0), "1,000");
  assert.equal(formatOutputAmount("999999999", 6), "999.999999");
  assert.equal(formatOutputAmount("1", 18), "< 0.000001");
});

test("chart swaps start with the selected native asset before holdings arrive", async () => {
  const { nativeSwapToken } = await import("../../src/components/Swap/nativeSwapToken");
  for (const [id, symbol, name] of [
    [56, "BNB", "BNB"], [999, "HYPE", "HYPE"], [143, "MON", "Monad"], [137, "POL", "POL"],
    [1, "ETH", "Ether"], [8453, "ETH", "Ether"], [4663, "ETH", "Ether"],
    [42161, "ETH", "Ether"], [57073, "ETH", "Ether"],
  ] as const) {
    const sell = nativeSwapToken(id, undefined);
    assert.ok(sell, String(id));
    assert.equal(sell.symbol, symbol);
    assert.equal(sell.name, name);
    assert.equal(sell.chainId, id);
    assert.equal(sell.contractAddress, "native");
    assert.equal(sell.balance, "0");
    assert.equal(sell.decimals, 18);
    assert.ok(sell.logoUrl);
    if (symbol !== "ETH") assert.doesNotMatch(sell.logoUrl, /ethereum/i);
  }
  assert.equal(nativeSwapToken(99999999, undefined), null);
});
