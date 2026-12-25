import assert from "node:assert/strict";
import test from "node:test";
import type { PublicClient } from "viem";
import { estimateBalance, refillBalance, reviewBalance } from "../../src/chrome/gas/reviewBalance";

test("only one quote can share a matching estimate, including an in-flight zero balance", async () => {
  let count = 0;
  const client = (url: string) => ({
    transport: { url }, getBalance: async () => BigInt(count++),
  }) as unknown as PublicClient;
  const a = client("https://base.example"), b = client("https://other.example");
  const owner = "0x1111111111111111111111111111111111111111";
  const other = "0x2222222222222222222222222222222222222222";
  const pending = estimateBalance(a, 8453, owner);
  assert.equal(await refillBalance(a, 8453, owner), 0n);
  assert.equal(await pending, 0n);
  assert.equal(await refillBalance(a, 8453, owner), 1n);
  assert.equal(await estimateBalance(a, 8453, owner), 2n);
  assert.equal(await refillBalance(a, 1, owner), 3n);
  assert.equal(await refillBalance(a, 8453, other), 4n);
  assert.equal(await refillBalance(b, 8453, owner), 5n);
});

test("old or failed reads cannot supply refill pricing", async t => {
  const handoff = reviewBalance();
  const now = Date.now();
  t.mock.method(Date, "now", () => now);
  await handoff.record("key", Promise.resolve(1n));
  t.mock.method(Date, "now", () => now + 5000);
  assert.equal(handoff.take("key"), undefined);
  await assert.rejects(handoff.record("key", Promise.reject(Error("offline"))));
  assert.equal(handoff.take("key"), undefined);
});
