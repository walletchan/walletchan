import assert from "node:assert/strict";
import test from "node:test";
import { assertFreshQuote, needsQuoteReview } from "../app/swap/quoteReview";
import type { SwapQuote } from "../app/swap/hooks/useSwapQuote";

const fee = { token: "ETH", amount: "400", type: "volume" };
const shown: SwapQuote = {
  sellToken: "ETH", buyToken: "USDC", sellAmount: "100000", buyAmount: "1000000000000000001",
  minBuyAmount: "1000000000000000000", liquidityAvailable: true,
  gas: "1", gasPrice: "1", totalNetworkFee: "1", allowanceTarget: "",
  issues: {}, route: { fills: [] }, fees: { integratorFee: fee },
};
const firm = { ...shown, transaction: { to: "router", data: "0x12345678", value: "100000", gas: "1", gasPrice: "1" } };

test("native swap and post-approval refresh require review for even a one-unit minimum drop or a changed fee", () => {
  assert.equal(needsQuoteReview(shown, firm), false);
  assert.equal(needsQuoteReview(shown, { ...firm, minBuyAmount: firm.buyAmount }), false);
  assert.equal(needsQuoteReview(shown, { ...firm, minBuyAmount: "999999999999999999" }), true);
  for (const fees of [
    { ...shown.fees, zeroExFee: { ...fee, amount: "150" } },
    { integratorFee: { ...fee, amount: "401" } },
    { integratorFee: { ...fee, token: "USDC" } },
    {},
  ]) {
    const changed = { ...firm, fees };
    assert.equal(needsQuoteReview(shown, changed), true);
    assert.equal(needsQuoteReview(changed, changed), false);
  }
});

test("reject mismatched or expired quotes, including expiry during allowance lookup", t => {
  t.mock.method(Date, "now", () => 1000);
  const timed = { ...firm, reviewExpiresAt: 2000 };
  assert.throws(() => needsQuoteReview(shown, { ...firm, buyToken: "OTHER" }), /matching/);
  assert.equal(needsQuoteReview(shown, timed), false);
  t.mock.method(Date, "now", () => 2000);
  assert.throws(() => assertFreshQuote(timed), /expired/);
  assert.throws(() => needsQuoteReview(shown, timed), /expired/);
});
