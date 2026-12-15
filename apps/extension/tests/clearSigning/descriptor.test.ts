import assert from "node:assert/strict";
import test from "node:test";
import { createChromeStorageHarness } from "../helpers/chromeStorageHarness";
import type { DescriptorLookup } from "../../src/chrome/clearSigning/types";

const ADDRESS = `0x${"A".repeat(40)}`;
const LOWER_ADDRESS = ADDRESS.toLowerCase();
test("legacy descriptor cache invalidation is prefix-only", async () => {
  const cache = await import("../../src/chrome/clearSigning/descriptorCache");
  const harness = createChromeStorageHarness({
    local: {
      "cs:desc:one": {},
      "cs:desc:two": {},
      "prefix-cs:desc:three": {},
      unrelated: {},
    },
  });
  try {
    assert.deepEqual(await cache.handleInvalidateClearSigningCache(), {
      cleared: 2,
    });
    assert.equal(harness.stores.local["cs:desc:one"], undefined);
    assert.equal(harness.stores.local["cs:desc:two"], undefined);
    assert.ok(harness.stores.local["prefix-cs:desc:three"]);
    assert.ok(harness.stores.local.unrelated);
  } finally {
    harness.restore();
  }
});

test("clear-signing settings default on and opt-out stores before purging", async () => {
  const settings = await import("../../src/chrome/clearSigning/settings");
  const harness = createChromeStorageHarness({
    local: { "cs:desc:cached": {}, unrelated: true },
  });
  try {
    assert.equal(await settings.getClearSigningEnabled(), true);
    await settings.setClearSigningEnabled(false);
    assert.equal(harness.stores.local["cs:enabled"], false);
    assert.equal(harness.stores.local["cs:desc:cached"], undefined);
    assert.deepEqual(
      harness.writes.map((write) => write.operation),
      ["set", "remove"],
    );

    harness.stores.local["cs:desc:retained"] = {};
    harness.clearObservations();
    await settings.setClearSigningEnabled(true);
    assert.ok(harness.stores.local["cs:desc:retained"]);
    assert.deepEqual(
      harness.writes.map((write) => write.operation),
      ["set"],
    );
  } finally {
    harness.restore();
  }
});

test("opt-out short-circuits cache and resolution; inputs retain exact bounds", async () => {
  const { handleGetClearSigningDescriptorWithDependencies } = await import(
    "../../src/chrome/clearSigning/handlers"
  );
  const afterEnabled: string[] = [];
  const disabled = await handleGetClearSigningDescriptorWithDependencies(
    {
      type: "GET_CLEAR_SIGNING_DESCRIPTOR",
      chainId: 8453,
      address: ADDRESS,
      kind: "calldata",
    },
    {
      getEnabled: async () => false,
      resolveDescriptor: async () => { afterEnabled.push("resolve"); return null; },
    },
  );
  assert.deepEqual(disabled, { descriptor: null, enabled: false });
  assert.deepEqual(afterEnabled, []);

  const calls: DescriptorLookup[] = [];
  for (const [selector, length] of [["0xNOTVALID", 8193], ["0xA9059CBB", 8192]] as const) {
    await handleGetClearSigningDescriptorWithDependencies({
      type: "GET_CLEAR_SIGNING_DESCRIPTOR", chainId: 8453, address: ADDRESS,
      kind: "eip712", selector, formatKey: "x".repeat(length),
    }, {
      getEnabled: async () => true,
      resolveDescriptor: async lookup => { calls.push(lookup); return null; },
    });
  }
  const [normalized, bounded] = calls;
  assert.deepEqual(normalized, {
    chainId: 8453,
    address: LOWER_ADDRESS,
    kind: "eip712",
    selector: undefined,
    formatKey: undefined,
  });
  assert.equal(bounded?.selector, "0xa9059cbb");
  assert.equal(bounded?.formatKey?.length, 8192);
});

test("refresh sends only a registry ETag and bounds the response", async () => {
  const { downloadRegistry } = await import("../../src/chrome/clearSigning/descriptorClient");
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async (input, init) => {
      const url = new URL(String(input));
      assert.equal(url.pathname, "/api/clearsigning/snapshot");
      assert.equal(url.search, "");
      assert.deepEqual(init?.headers, { "If-None-Match": '"revision"' });
      assert.equal(init?.redirect, "error");
      assert.equal(init?.credentials, "omit");
      assert.equal(init?.referrerPolicy, "no-referrer");
      return new Response(null, { status: 304 });
    };
    assert.equal((await downloadRegistry('"revision"')).status, 304);
    globalThis.fetch = async () => new Response("", { headers: { "content-length": "8388609" } });
    await assert.rejects(downloadRegistry(null), /exceeded/);
  } finally {
    globalThis.fetch = original;
  }
});
