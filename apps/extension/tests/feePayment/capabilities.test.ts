import assert from "node:assert/strict";
import test from "node:test";

import {
  buildFeePaymentTokenOptions,
  evaluateTokenFeePaymentEligibility,
} from "../../src/chrome/feePayment/capabilities";
import { WALLETCHAN_OFFICIAL_DELEGATE } from "../../src/chrome/feePayment/constants";
import { getPimlicoFeeTokens } from "../../src/chrome/feePayment/tokens";

for (const accountType of ["privateKey", "seedPhrase"] as const) {
  test(`${accountType} can include the one-time official delegation`, () => {
    assert.deepEqual(
      evaluateTokenFeePaymentEligibility({
        accountType,
        chainId: 8453,
        hasDeployment: false,
        onchainDelegate: null,
      }),
      { available: true, oneTimeUpgrade: true },
    );
  });
}

test("Bankr is enabled only after the official delegation already exists", () => {
  assert.deepEqual(
    evaluateTokenFeePaymentEligibility({
      accountType: "bankr",
      chainId: 8453,
      hasDeployment: false,
      onchainDelegate: WALLETCHAN_OFFICIAL_DELEGATE,
    }),
    { available: true },
  );
  assert.match(
    evaluateTokenFeePaymentEligibility({
      accountType: "bankr",
      chainId: 8453,
      hasDeployment: false,
      onchainDelegate: null,
    }).unavailableReason ?? "",
    /Enable WalletChan's smart account/,
  );
});

for (const onchainDelegate of [null, WALLETCHAN_OFFICIAL_DELEGATE] as const) {
  test(`Ledger fails closed with ${onchainDelegate ? "the official delegate" : "no delegate"}`, () => {
    const eligibility = evaluateTokenFeePaymentEligibility({
      accountType: "ledger",
      chainId: 8453,
      hasDeployment: false,
      onchainDelegate,
    });
    assert.equal(eligibility.available, false);
    assert.match(eligibility.unavailableReason ?? "", /Ledger accounts/);
    assert.equal(eligibility.oneTimeUpgrade, undefined);
  });
}

test("view-only, deployment, and foreign-delegate requests fail closed", () => {
  assert.equal(
    evaluateTokenFeePaymentEligibility({
      accountType: "impersonator",
      chainId: 8453,
      hasDeployment: false,
      onchainDelegate: WALLETCHAN_OFFICIAL_DELEGATE,
    }).available,
    false,
  );
  assert.match(
    evaluateTokenFeePaymentEligibility({
      accountType: "privateKey",
      chainId: 8453,
      hasDeployment: true,
      onchainDelegate: null,
    }).unavailableReason ?? "",
    /contract deployment/,
  );
  assert.match(
    evaluateTokenFeePaymentEligibility({
      accountType: "seedPhrase",
      chainId: 8453,
      hasDeployment: false,
      onchainDelegate: "0x1111111111111111111111111111111111111111",
    }).unavailableReason ?? "",
    /different smart-account delegate/,
  );
});

test("zero-balance fee tokens stay visible alongside selectable funded tokens", () => {
  const tokens = getPimlicoFeeTokens(8453);
  const options = buildFeePaymentTokenOptions({
    feeTokens: tokens,
    balances: [0n, 12_345n],
    eligibility: { available: true },
  });

  assert.deepEqual(options.map(({ symbol, balance }) => ({ symbol, balance })), [
    { symbol: "USDC", balance: "0" },
    { symbol: "USDT", balance: "12345" },
  ]);
  assert.deepEqual(options.map(option => option.available), [false, true]);
});

test("an unavailable balance is not mistaken for a confirmed zero balance", () => {
  const [token] = getPimlicoFeeTokens(8453);
  const options = buildFeePaymentTokenOptions({
    feeTokens: [token],
    balances: [undefined],
    eligibility: { available: false, unavailableReason: "Balance unavailable" },
  });

  assert.equal(options.length, 1);
  assert.equal(options[0].balance, undefined);
  assert.equal(options[0].available, false);
});

for (const accountType of [
  "bankr",
  "privateKey",
  "seedPhrase",
  "ledger",
  "impersonator",
] as const) {
  test(`${accountType} can inspect but cannot select a zero-balance fee token`, () => {
    const [token] = getPimlicoFeeTokens(8453);
    const eligibility = evaluateTokenFeePaymentEligibility({
      accountType,
      chainId: 8453,
      hasDeployment: false,
      onchainDelegate: WALLETCHAN_OFFICIAL_DELEGATE,
    });
    const options = buildFeePaymentTokenOptions({
      feeTokens: [token],
      balances: [0n],
      eligibility,
    });

    assert.equal(options.length, 1);
    assert.equal(options[0].balance, "0");
    assert.equal(options[0].available, false);
    assert.equal(options[0].insufficientBalance, true);
    assert.equal(options[0].unavailableReason, `Balance 0 ${token.symbol}`);
  });
}
