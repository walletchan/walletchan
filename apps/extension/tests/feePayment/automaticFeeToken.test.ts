import { orderedFeeOptions } from "../../src/components/feePaymentUi";
import assert from "node:assert/strict";
import test from "node:test";
import { automaticFeeToken } from "../../src/components/FeePayment/model/automaticFeeToken";
import { evaluateTokenFeePaymentEligibility } from "../../src/chrome/feePayment/capabilities";
import type { FeePaymentOption } from "../../src/chrome/feePayment/capabilities";
import { WALLETCHAN_OFFICIAL_DELEGATE } from "../../src/chrome/feePayment/constants";

const token = (balance: string | undefined, available = true): FeePaymentOption => ({
  id: "0x0000000000000000000000000000000000000001",
  symbol: "USDC", decimals: 6, balance, available,
});

test("a native shortfall waits for an eligible tank before any ERC-20 quote", () => {
  const options = [token("1000000")];
  assert.equal(automaticFeeToken(options, true, false, {}), "check-tank");
  assert.equal(automaticFeeToken(options, true, false, { coversMinimum: true }), "gas-tank");
  assert.equal(automaticFeeToken([], true, false, { coversMinimum: true }), "gas-tank");
  assert.equal(automaticFeeToken(options, true, false, { coversMinimum: false }), options[0].id);
  assert.equal(automaticFeeToken(options, false, false, {}), null);
  assert.equal(automaticFeeToken(options, true, true, { coversMinimum: true }), null);
});

test("low native balance selects any positive base-unit ERC20 balance in catalog order", () => {
  const funded = token("1");
  assert.equal(automaticFeeToken([
    { ...funded, id: "native" }, token("0"), token(undefined), funded,
    { ...funded, id: "0x0000000000000000000000000000000000000002" },
  ], true, false), funded.id);
});

test("zero, unknown, malformed, negative and unavailable balances keep the native warning", () => {
  for (const balance of [undefined, "", "0", "0x0", "-1", "invalid", "1.0"]) {
    assert.equal(automaticFeeToken([token(balance)], true, false), null);
  }
  assert.equal(automaticFeeToken([token("100", false)], true, false), null);
  assert.equal(automaticFeeToken([], true, false), null);
});

test("sufficient native balance and locked/force-inclusion reviews never switch", () => {
  assert.equal(automaticFeeToken([token("1")], false, false), null);
  assert.equal(automaticFeeToken([token("1")], true, true), null);
});

for (const accountType of ["privateKey", "seedPhrase", "bankr", "ledger", "impersonator"] as const) {
  test(`${accountType} automatic selection obeys background eligibility`, () => {
    for (const onchainDelegate of [null, WALLETCHAN_OFFICIAL_DELEGATE] as const) {
      const eligibility = evaluateTokenFeePaymentEligibility({
        accountType, chainId: 8453, hasDeployment: false, onchainDelegate,
      });
      const supported = accountType === "privateKey" || accountType === "seedPhrase" ||
        (accountType === "bankr" && onchainDelegate !== null);
      assert.equal(automaticFeeToken([{ ...token("1"), ...eligibility }], true, false),
        supported ? token("1").id : null);
    }
  });
}

test("known native insufficiency selects the first funded token without a gas quote", () => {
  const native = { id: "native", symbol: "ETH", decimals: 18, available: true, balance: "0", insufficientBalance: true } as const;
  assert.equal(automaticFeeToken([native, token("1")], false, false), token("1").id);
  assert.equal(automaticFeeToken([native, token("1")], false, true), null);
  assert.equal(automaticFeeToken([{ ...native, insufficientBalance: undefined }, token("1")], false, false), null);
  assert.equal(automaticFeeToken([{ ...native, insufficientBalance: false }, token("1")], false, false), null);
});

test("picker shows funded balances first without changing the automatic selection order", () => {
  const native: FeePaymentOption = { ...token(undefined), id: "native", symbol: "ETH" };
  const zero = token("0", false), first = token("1"), second = token("200"), unknown = token(undefined);
  const options = [native, zero, first, unknown, second];
  assert.deepEqual(orderedFeeOptions(options, "0"), [first, second, unknown, native, zero]);
  assert.deepEqual(orderedFeeOptions(options, "1"), [native, first, second, unknown, zero]);
  assert.deepEqual(options, [native, zero, first, unknown, second]);
});
