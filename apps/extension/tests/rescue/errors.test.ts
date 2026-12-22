import { test } from "node:test";
import assert from "node:assert/strict";
import { checkedRead, payerFundsMessage, rescueMessage } from "../../src/chrome/rescue/errors";
import { RescueError } from "../../src/chrome/rescue/policy";

test("payer warnings group by native currency and distinguish the gas payer from the source", () => {
  assert.equal(payerFundsMessage(1), payerFundsMessage(42161));
  assert.equal(payerFundsMessage(1), "The gas payer doesn’t have enough ETH. Choose another payer.");
  assert.match(payerFundsMessage(56), /enough BNB/);
  assert.match(payerFundsMessage(137), /enough POL/);
});

test("failed reads show the failed check without repeating untrusted RPC text", async () => {
  const raw = new Error("insufficient funds! secret key in https://rpc.example/key");
  const fallback = "Can’t check the gas payer’s balance.";
  assert.equal(rescueMessage(raw, fallback), fallback);
  assert.equal(rescueMessage(new RescueError("Choose another payer."), fallback), "Choose another payer.");
  assert.equal(rescueMessage({ cause: { status: 429, message: raw.message } }, fallback),
    "Too many requests. Wait a moment or switch RPCs.");
  await assert.rejects(checkedRead(Promise.reject(raw), fallback), { message: fallback });
  await assert.rejects(checkedRead(Promise.reject(raw), "Can’t check assets.", payerFundsMessage(1)),
    { message: payerFundsMessage(1) + " Can’t check assets." });
});
