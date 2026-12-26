import { ADDRESS, account, establishSession, publicQuote, requestFor } from "./shieldFixture";
import assert from "node:assert/strict";
import test from "node:test";

import { decodePrivacyShieldReviewIntent } from "../../src/chrome/privacy/deposit/intent";
import {
  preparePrivacyShieldReview,
  PrivacyShieldReviewError,
} from "../../src/chrome/privacy/deposit/prepare";
import { PrivacyShieldQuoteError } from "../../src/chrome/privacy/deposit/quotePolicy";
import { createChromeStorageHarness } from "../helpers/chromeStorageHarness";

const MASTER_PASSWORD = "privacy-review-master";

test("review preparation supports every custody wallet without persistence", async () => {
  const identity = await import("../../src/chrome/privacy/identity");

  for (const type of ["bankr", "privateKey", "seedPhrase", "ledger", "keycardShell"] as const) {
    const source = account(type, "review");
    const harness = createChromeStorageHarness({
      local: { accounts: [source] },
      sync: { activeAccountId: source.id, autoLockTimeout: 60_000 },
    });
    const session = await establishSession(MASTER_PASSWORD);
    try {
      assert.deepEqual(await identity.ensurePrivacyIdentityInitialized(), {
        success: true,
        status: "ready",
      });
      const writesBefore = harness.writes.length;
      const prepare = () =>
        preparePrivacyShieldReview(requestFor(source), {
          quotePrivacyShield: async () => publicQuote(),
        });
      const first = await prepare();
      const second = await prepare();
      const decoded = decodePrivacyShieldReviewIntent(first.intent);

      assert.equal(first.accountType, type);
      assert.equal(first.intent.submittable, false);
      assert.equal(decoded.sourceAddress, ADDRESS);
      assert.equal(decoded.valueWei, 101_010_101_010_101_010n);
      assert.equal(decoded.shieldedAmountWei, 100_000_000_000_000_000n);
      assert.equal(second.intent.callData, first.intent.callData);
      assert.equal(harness.writes.length, writesBefore);
      assert.equal("nullifier" in first.intent, false);
      assert.equal("secret" in first.intent, false);
    } finally {
      session.clearInMemoryAuthCache();
      harness.restore();
    }
  }
});

test("review preparation blocks agent, view-only, and unaffordable paths", async () => {
  const identity = await import("../../src/chrome/privacy/identity");
  const source = account("privateKey", "review");
  const harness = createChromeStorageHarness({
    local: { accounts: [source] },
    sync: { activeAccountId: source.id, autoLockTimeout: 60_000 },
  });
  const session = await establishSession(MASTER_PASSWORD);
  try {
    assert.equal((await identity.ensurePrivacyIdentityInitialized()).success, true);

    let quoteCalls = 0;
    session.setCachedPasswordType("agent");
    await assert.rejects(
      preparePrivacyShieldReview(requestFor(source), {
        quotePrivacyShield: async () => {
          quoteCalls += 1;
          return publicQuote();
        },
      }),
      (error: unknown) =>
        error instanceof PrivacyShieldReviewError &&
        error.code === "auth-required",
    );
    assert.equal(quoteCalls, 0);

    session.setCachedPasswordType("master");
    await assert.rejects(
      preparePrivacyShieldReview(requestFor(source), {
        quotePrivacyShield: async () => publicQuote(false),
      }),
      (error: unknown) =>
        error instanceof PrivacyShieldReviewError &&
        error.code === "insufficient-funds",
    );

    const impersonator = account("impersonator", "review");
    await assert.rejects(
      preparePrivacyShieldReview(requestFor(impersonator), {
        getAccountById: async () => impersonator,
        quotePrivacyShield: async () => publicQuote(),
      }),
      (error: unknown) =>
        error instanceof PrivacyShieldQuoteError &&
        error.code === "view-only-account",
    );
  } finally {
    session.clearInMemoryAuthCache();
    harness.restore();
  }
});
