import assert from "node:assert/strict";
import test from "node:test";
import { formatStakingBalance } from "../../src/components/Staking/model/stakingFormatting";
import { compactShares, feeTier } from "../../src/components/Staking/model/feeTier";

const token = 10n ** 18n;
test("sWCHAN tier cutoffs are inclusive to one raw share unit", () => {
  assert.equal(feeTier(null), null);
  assert.equal(feeTier(0n)?.index, 0);
  for (const [i, n] of [50_000_000n, 500_000_000n, 1_000_000_000n].entries()) {
    const cutoff = n * token;
    assert.equal(feeTier(cutoff - 1n)?.index, i);
    assert.equal(feeTier(cutoff - 1n)?.remaining, 1n);
    assert.equal(feeTier(cutoff)?.index, i + 1);
    assert.equal(feeTier(cutoff + 1n)?.index, i + 1);
  }
});

test("tier progress uses the earned interval and never rounds up a stake", () => {
  const elite = feeTier(350_000_000n * token)!;
  assert.equal(elite.progress, 0.6666);
  assert.equal(compactShares(elite.remaining), "150M");
  assert.equal(compactShares(500_000_000n * token - 1n), "499.99M");
  assert.equal(compactShares(1n, true), "<0.01");
  assert.equal(feeTier(2_000_000_000n * token)?.progress, 1);
});

test("staking tooltip groups shares and rounds to two decimal places", () => {
  assert.equal(formatStakingBalance(999_995000000000000000n), "1,000.00");
  assert.equal(formatStakingBalance(0n), "0.00");
  assert.equal(formatStakingBalance(350_000_000n * token), "350,000,000.00");
  assert.equal(formatStakingBalance(22_857_551_623912345678901234n), "22,857,551.62");
});
