import assert from "node:assert/strict";
import test from "node:test";
import { Client, Constants } from "gridplus-sdk";
import { gridPlusFailure } from "../../src/chrome/gridplus/errors";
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
  await assert.rejects(makeClient().connect("SD0001"), (error: Error) => {
    assert.deepEqual(gridPlusFailure(error), { ok: false, code: "timeout" });
    assert.doesNotMatch(error.message, /body deadline/);
    return true;
  });
});

test("real SDK device responses expose only known failure identifiers", async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  for (const [status, code] of [
    [130, "busy"], [131, "timeout"], [132, "declined"], [133, "pairingFailed"], [134, "pairingDisabled"],
    [137, "timeout"], [138, "wrongWallet"], [139, "locked"], [135, null], [142, null], [255, null],
  ] as const) {
    let calls = 0;
    globalThis.fetch = async () => {
      calls++;
      // Lattice response header with a one-byte error payload.
      return Response.json({ status: 200, message: "0100000000000001" + status.toString(16) + "00000000" });
    };
    await assert.rejects(makeClient().connect("SD0001"), (error: Error) => {
      assert.deepEqual(gridPlusFailure(error), code ? { ok: false, code } : { ok: false });
      return true;
    });
    assert.equal(calls, 1);
  }
});

test("network and relay failures cannot inject device messages or expose relay content", async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const text = "Device Locked / pairing-secret / Request declined by user";
  for (const reply of [
    async () => { throw new TypeError(text); },
    async () => new Response(text, { status: 503 }),
    async () => Response.json({ status: 404, message: text, responseCode: 139 }),
  ]) {
    globalThis.fetch = reply;
    await assert.rejects(makeClient().connect("SD0001"), (error: Error) => {
      assert.deepEqual(gridPlusFailure(error), { ok: false, code: "offline" });
      assert.doesNotMatch(error.message, /pairing-secret/);
      return true;
    });
  }
});

test("SDK signing failures do not log the request or error", async t => {
  const logs = t.mock.method(console, "error", () => {});
  await assert.rejects(makeClient().sign({ data: { payload: "0x1234" } } as never));
  assert.equal(logs.mock.callCount(), 0);
});

test("setup and reconnect uppercase pairing codes without changing the device ID", async () => {
  const client = gridPlusSdk.create("01".repeat(32));
  const requests: unknown[] = [];
  client.request = async <T>(method: string, params: unknown) => {
    requests.push([method, params]);
    return false as T;
  };
  await client.connect("aB123c");
  for (const code of ["ab12cD", "12345678", "aBcD1234"]) await client.pair(code);
  assert.deepEqual(requests, [
    ["connect", "aB123c"], ["pair", "AB12CD"], ["pair", "12345678"], ["pair", "ABCD1234"],
  ]);
});
