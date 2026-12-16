import assert from "node:assert/strict";
import test from "node:test";
import { Client, Constants } from "gridplus-sdk";
import { gridPlusSdk } from "../../src/chrome/gridplus/sdk";

const makeClient = () => new Client({ name: "WalletChan", privKey: "01".repeat(32), timeout: 20, retryCount: 0, skipRetryOnWrongWallet: true });

test("pinned SDK honors zero retries and proxy constants match the real package", () => {
  assert.equal(JSON.parse(makeClient().getStateData()).retryCount, 0);
  assert.equal(gridPlusSdk.signing.CURVES.SECP256K1, Constants.SIGNING.CURVES.SECP256K1);
  assert.equal(gridPlusSdk.signing.HASHES.KECCAK256, Constants.SIGNING.HASHES.KECCAK256);
  for (const encoding of ["EVM", "EIP7702_AUTH", "EIP7702_AUTH_LIST"] as const) {
    assert.equal(gridPlusSdk.signing.ENCODINGS[encoding], Constants.SIGNING.ENCODINGS[encoding]);
  }
});

test("SDK relay egress rejects redirects/ambient credentials and oversized responses", async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  let calls = 0;
  let cancelled = false;
  globalThis.fetch = async (_url, options) => {
    calls++;
    assert.equal(options?.redirect, "error");
    assert.equal(options?.credentials, "omit");
    assert.equal(options?.referrerPolicy, "no-referrer");
    return new Response(new ReadableStream({ cancel() { cancelled = true; } }), { headers: { "content-length": String(1024 * 1024 + 1) } });
  };
  await assert.rejects(makeClient().connect("SD0001"));
  assert.equal(calls, 1);
  assert.equal(cancelled, true);

  globalThis.fetch = async () => new Response(new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(1024 * 1024 + 1)); }, cancel() { cancelled = true; } }));
  cancelled = false;
  await assert.rejects(makeClient().connect("SD0001"));
  assert.equal(cancelled, true);
});

test("SDK relay deadline covers body streaming after headers arrive", async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async (_url, options) => new Response(new ReadableStream({ start(controller) {
    options?.signal?.addEventListener("abort", () => controller.error(new Error("body deadline")), { once: true });
  } }));
  await assert.rejects(makeClient().connect("SD0001"), /body deadline/);
});
