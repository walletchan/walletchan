import assert from "node:assert/strict";
import test from "node:test";
import { BUNGEE_NATIVE_TOKEN as eth, type BungeeManualRoute } from "@walletchan/shared/bungee";
import { bridgeImpactQuote } from "../../src/components/Swap/bridgeRouteUtils";
import { calculatePriceImpact, type ImpactQuote } from "../../src/components/Swap/priceImpact";

const usdc = "0x" + "ab".repeat(20);
function quote(token: string, amount: string): ImpactQuote {
  return {
    sellToken: eth, buyToken: usdc, sellAmount: "1000000000000000000", buyAmount: "96800000",
    feeBps: "40", fees: { integratorFee: { type: "volume", token, amount } },
  };
}

test("output fee uses actual units, retains provider costs and keeps the quoted output net", () => {
  const q = quote(usdc.toUpperCase(), "300000");
  q.fees.zeroExFee = { token: usdc, amount: "150000", type: "volume" };
  assert.equal(calculatePriceImpact(100, 96.8, q)?.toFixed(2), "2.90");
  assert.equal(q.buyAmount, "96800000");
  assert.equal(calculatePriceImpact(0, 96.8, q), null);
  assert.equal(calculatePriceImpact(100, 0, q), null);
});

test("input fee reduces only the value entering the route", () => {
  const q = quote(eth, "4000000000000000");
  assert.equal(calculatePriceImpact(100, 96.8, q)?.toFixed(2), "2.81");
  assert.equal(calculatePriceImpact(100, 99.6, q), 0);
  assert.ok(calculatePriceImpact(100, 96, q)! > 3);
});

test("unrecognized, excessive or exempt fees cannot hide a warning", () => {
  for (const q of [quote(usdc, "400000"), quote(usdc, "-1"), quote(usdc, "1e5"),
    quote("0x" + "cd".repeat(20), "300000"), { ...quote(usdc, "300000"), feeBps: "0" },
    { ...quote(usdc, "300000"), feeBps: "9000" }, undefined]) {
    assert.equal(calculatePriceImpact(100, 96.8, q)?.toFixed(2), "3.20");
  }
});

test("ETH bridge identifies the fee chain on both normalized and legacy routes", () => {
  const input = { token: { address: eth, chainId: 8453 }, amount: "538444000000000000" };
  const amount = "1076888000000000";
  const route: BungeeManualRoute = {
    quoteId: "route",
    output: { token: { address: eth, chainId: 2 }, amount: "537258000000000000" },
    socketRoute: { routeDetails: { feeDetails: {
      feeTakerAddress: usdc, feeAmount: amount, feeBps: 20, feeToken: input.token,
    } } },
  };
  const response = { success: true, feeBps: "20", result: { input, manualRoutes: [route] } };
  const impact = () => calculatePriceImpact(839.38, 837.53, bridgeImpactQuote(response, route), 8453, 2)?.toFixed(2);
  assert.equal(impact(), "0.02");
  route.walletFee = { token: eth, amount, chainId: 8453 };
  assert.equal(impact(), "0.02");
  route.walletFee = { token: eth, amount: "1000000000000000", chainId: 2 };
  assert.equal(impact(), "0.03");
  route.walletFee = { token: eth, amount };
  assert.equal(impact(), "0.22");
  route.walletFee = null;
  assert.equal(impact(), "0.22");
});
