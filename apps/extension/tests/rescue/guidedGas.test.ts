import test from "node:test";
import assert from "node:assert/strict";
import { guidedGas, priceGuidedGas, quoteRescueGas, type GasChoice } from "../../src/chrome/rescue/guidedGas";
import { rescueFeeTerms } from "../../src/chrome/rescue/capabilities";

import { zeroAddress } from "viem";
const assets = [{ kind: "native" as const, id: "0", token: zeroAddress }];
const calls = Array.from({ length: 3 }, () => ({ to: zeroAddress, data: "0x" as const, value: 1n }));
const base = 1_000_000_000n;
const { tip, maxFee } = rescueFeeTerms(1, base);
const options = guidedGas(1, 500000n, base, tip, maxFee);
const custom = { gasLimit: "600000", maxPriorityFeePerGas: "250000000", maxFeePerGas: "1750000000" };
const price = (choice: GasChoice) => priceGuidedGas(1, "flashbots", options, 500000n * maxFee, choice);

test("Normal preserves the reviewed rescue fee and each preset uses its displayed cap", () => {
  assert.equal(price("standard").maxFee, String(maxFee));
  assert.equal(price("standard").tip, String(tip));
  for (const tier of ["slow", "standard", "fast"] as const) {
    const result = price(tier);
    assert.equal(result.maxCost, String(BigInt(options.tiers[tier].maxFeePerGas) * 500000n));
    assert.equal(result.gasOptions.tier, tier);
    assert.equal(result.insufficientFunds, tier === "fast");
    assert.equal(result.feeTooLow, false);
  }
});

test("custom limit and fees update the ceiling, keeping the preset gas limit intact", () => {
  const result = price(custom);
  assert.equal(result.maxCost, "1050000000000000");
  assert.equal(result.gasOptions.tier, "custom");
  assert.equal(result.gasOptions.defaultGas, "500000");
  assert.equal(result.insufficientFunds, false);
  assert.equal(price({ ...custom, maxFeePerGas: "1249999999" }).feeTooLow, true);
});

test("malformed gas, invalid private tips and over-cap overrides are rejected", () => {
  for (const choice of [
    null, "urgent", {}, ...["0", "-1", "1e6", "21000.0", "16777217", 500000].map(gasLimit => ({ ...custom, gasLimit })),
    { ...custom, maxFeePerGas: "150000000001" }, { ...custom, maxPriorityFeePerGas: "0" },
    { ...custom, maxPriorityFeePerGas: "2000000000" }, { ...custom, maxFeePerGas: ["1234567890"] },
  ]) assert.throws(() => price(choice as GasChoice));
  const bnb = guidedGas(56, 500000n, 0n, 100000000n, 100000000n);
  assert.throws(() => priceGuidedGas(56, "48club", bnb, 10n ** 18n, custom));
  assert.equal(priceGuidedGas(56, "48club", bnb, 10n ** 18n, "fast").maxFee, "150000000");
});

test("sponsored fees use the complete call count and remain editable when underfunded", () => {
  const initial = quoteRescueGas(1, "flashbots", assets, base, undefined, 0n, undefined, calls);
  assert.equal(initial.gas, "1650000");
  assert.equal(initial.insufficientFunds, true);
  assert.equal(initial.maxCost, String(1650000n * maxFee));
  const fees = quoteRescueGas(1, "flashbots", assets, base, undefined, 10n ** 18n, custom, calls);
  assert.equal(fees.gas, custom.gasLimit);
  assert.equal(fees.gasOptions.defaultGas, initial.gas);
  assert.equal(fees.gasOptions.tier, "custom");
  assert.equal(fees.insufficientFunds, false);
  assert.equal(quoteRescueGas(1, "flashbots", assets, base, undefined, 0n).gas, "325000");
});

test("estimated fees exclude the buffer while funding checks cover the full signed cap", () => {
  const cap = 325000n * maxFee;
  const quote = quoteRescueGas(1, "flashbots", assets, base, undefined, cap);
  assert.equal(quote.gas, "325000");
  assert.equal(quote.maxCost, String(cap));
  assert.equal(quote.estimatedCost, String(250000n * (base + tip)));
  assert.equal(quote.insufficientFunds, false);
  assert.equal(priceGuidedGas(1, "flashbots", quote.gasOptions, cap - 1n).insufficientFunds, true);
  assert.equal(priceGuidedGas(1, "flashbots", quote.gasOptions, cap, { ...custom, gasLimit: "21000" }).estimatedCost, undefined);
});

test("a measured batch uses its inner cost and an unmeasured opaque batch keeps its ceiling", () => {
  const measured = quoteRescueGas(1, "public", assets, base, tip, 10n ** 18n, undefined, calls, 120000n);
  assert.equal(measured.gas, "468000");
  assert.equal(measured.gasOptions.estimatedGas, "360000");
  const fallback = quoteRescueGas(1, "public", assets, base, tip, 10n ** 18n, undefined, calls);
  assert.equal(fallback.gas, "1650000");
  assert.equal(fallback.estimatedCost, undefined);
});
