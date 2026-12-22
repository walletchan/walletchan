import assert from "node:assert/strict";
import test from "node:test";

test("enabled GridPlus privacy requests reach the existing preparation handlers", async () => {
  Object.assign(globalThis, { __WALLETCHAN_GRIDPLUS_ENABLED__: true });
  try {
    const { createBackgroundPrivacyMessageRouter } = await import("../../src/chrome/background/privacyRouter");
    const calls: string[] = [];
    const stop = (name: string) => async (): Promise<never> => {
      calls.push(name);
      throw new Error("fixture stops before preparation");
    };
    const route = createBackgroundPrivacyMessageRouter({
      quotePrivacyShield: stop("quote"),
      preparePrivacyShieldReview: stop("review"),
      preparePrivacyShieldOperation: stop("shield"),
      preparePrivacyDirectUnshield: stop("direct"),
      materializeIndexedPrivacyShieldCommitments: (async () => ({})) as any,
      preparePrivacyRagequit: stop("exit"),
      preparePrivacyRagequitBatch: stop("batch"),
    });
    const requestId = "00000000-0000-4000-8000-000000000011";
    const account = { accountId: "test", accountType: "gridplus", accountAddress: "0x" + "22".repeat(20) };
    const first = { ...account, commitmentId: "one", sourceOperationId: null, expectedAmountWei: "100" };
    const send = (message: object) => new Promise(resolve => route(message, resolve));
    await send({ ...account, type: "privacyQuoteShield", amount: "1" });
    await send({ ...account, type: "privacyPrepareShieldReview", amount: "1", grossAmountWei: "10" });
    await send({ ...account, type: "privacyPrepareShield", amount: "1", grossAmountWei: "10", requestId });
    await send({ ...account, type: "privacyPrepareDirectUnshield", amountWei: "10", recipient: account.accountAddress, requestId });
    await send({ ...first, type: "privacyPrepareRagequit", requestId });
    await send({ type: "privacyPrepareRagequitBatch", requestId, selections: [first, { ...first, commitmentId: "two" }] });
    assert.deepEqual(calls, ["quote", "review", "shield", "direct", "exit", "batch"]);
  } finally {
    Reflect.deleteProperty(globalThis, "__WALLETCHAN_GRIDPLUS_ENABLED__");
  }
});
