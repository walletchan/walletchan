import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import test from "node:test";
import { parseRegistry, lookupDescriptor } from "../../src/chrome/clearSigning/registry";
import { RegistryStore, type RegistryRecord } from "../../src/chrome/clearSigning/registryStore";
import { registerClearSigningRefresh } from "../../src/chrome/background/lifecycle/clearSigningRefresh";

const now = 1_800_000_000_000;
const address = "0x" + "1".repeat(40);
const lookup = { chainId: 1, kind: "calldata" as const, address, selector: "0xa9059cbb" };
function fixture(owner: string, generatedAt = now, binding = address) {
  const descriptors = ["approve(address spender,uint256 value)", "transfer(address to,uint256 value)"].map(key => ({
    context: { contract: { deployments: [{ chainId: 1, address }] } },
    metadata: { owner }, display: { formats: { [key]: { intent: owner } } },
  }));
  const entries = { [`1:${binding}:calldata`]: [0, 1] };
  const revision = createHash("sha256").update(JSON.stringify({ entries, descriptors })).digest("hex");
  return JSON.stringify({ schema: 1, generatedAt, revision, entries, descriptors });
}

test("packaged registry validates and resolves typed data locally", async () => {
  const text = gunzipSync(readFileSync(new URL("../../public/clear-signing.json.gz", import.meta.url))).toString("utf8");
  const registry = await parseRegistry(text, Date.now());
  const query = { chainId: 1, kind: "eip712" as const, address: "0x6b175474e89094c44da98b954eedeac495271d0f",
    formatKey: "Permit(address holder,address spender,uint256 nonce,uint256 expiry,bool allowed)" };
  assert.ok(lookupDescriptor(registry, query));
  assert.equal(lookupDescriptor(registry, { ...query, formatKey: "Unknown()" }), null);
});

test("checksum, schema, future times and mismatched deployment bindings fail closed", async () => {
  for (const text of [fixture("x").replace('"owner":"x"', '"owner":"y"'),
    fixture("x").replace('"schema":1', '"schema":2'), fixture("x", now + 600_000),
    fixture("x", now, "0x" + "2".repeat(40))]) {
    await assert.rejects(parseRegistry(text, now));
  }
});

test("local lookups never download and updates survive restarts and reject rollback", async () => {
  let time = now;
  let record: RegistryRecord | undefined;
  let enabled = false;
  const downloads: (string | null)[] = [];
  let response = { status: 200, text: fixture("updated", now) };
  const deps = {
    read: async () => record, write: async (value: RegistryRecord) => { record = value; },
    enabled: async () => enabled, now: () => time, bundled: async () => fixture("baseline", now - 1000),
    download: async (tag: string | null) => { downloads.push(tag); return response; },
  };
  const store = new RegistryStore(deps);
  await store.refresh();
  enabled = true;
  assert.equal((await store.lookup(lookup))?.metadata?.owner, "baseline");
  assert.equal(await store.lookup({ ...lookup, chainId: 2 }), null);
  assert.equal(downloads.length, 0);
  await Promise.all([store.refresh(), store.refresh()]);
  assert.equal(downloads.length, 1);
  assert.equal((await store.lookup(lookup))?.metadata?.owner, "updated");
  const restarted = new RegistryStore(deps);
  await restarted.refresh();
  assert.equal(downloads.length, 1);
  for (const result of [{ status: 304, text: "" }, { status: 503, text: "" },
    { status: 200, text: "{" }, { status: 200, text: fixture("old", now - 1) }]) {
    time += 86_400_000;
    response = result;
    await restarted.refresh();
    assert.equal((await restarted.lookup(lookup))?.metadata?.owner, "updated");
  }
  assert.equal(downloads.length, 5);
  assert.equal(downloads[1], '"' + JSON.parse(fixture("updated")).revision + '"');
  const offline = new RegistryStore({ ...deps, read: async () => ({ text: "{" }),
    write: async () => { throw new Error("quota"); }, download: async () => { throw new Error("offline"); } });
  await offline.refresh();
  assert.equal((await offline.lookup(lookup))?.metadata?.owner, "baseline");
});

test("only the dedicated alarm starts a refresh, never worker startup", async () => {
  let name = "";
  let listener!: (alarm: { name: string }) => void;
  let calls = 0;
  registerClearSigningRefresh({
    get: async () => undefined,
    create: async (id: string) => { name = id; },
    onAlarm: { addListener: (fn: typeof listener) => { listener = fn; } },
  } as any, async () => { calls++; });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.ok(name);
  listener({ name: "unrelated" });
  assert.equal(calls, 0);
  listener({ name });
  assert.equal(calls, 1);
});

test("an in-flight network refresh cannot stall confirmations or commit after opt-out", async () => {
  let enabled = true;
  let writes = 0;
  let start!: () => void;
  let finish!: () => void;
  const started = new Promise<void>(resolve => { start = resolve; });
  const pending = new Promise<void>(resolve => { finish = resolve; });
  const store = new RegistryStore({
    read: async () => null,
    write: async () => { writes++; },
    enabled: async () => enabled,
    now: () => now,
    bundled: async () => fixture("baseline", now - 1000),
    download: async () => {
      start();
      await pending;
      return { status: 200, text: fixture("next") };
    },
  });
  const refresh = store.refresh();
  await started;
  assert.equal((await store.lookup(lookup))?.metadata?.owner, "baseline");
  enabled = false;
  finish();
  await refresh;
  assert.equal(writes, 0);
  assert.equal((await store.lookup(lookup))?.metadata?.owner, "baseline");
});

test("a checksum-valid update with malformed display fields preserves the last valid registry", async () => {
  let record: RegistryRecord | undefined;
  for (const format of [
    { fields: [{ path: "calls", fields: [null] }] },
    { fields: [{ format: 123 }] },
    { required: [false] },
    { excluded: "spender" },
  ]) {
    const candidate = JSON.parse(fixture("invalid"));
    candidate.descriptors[1].display.formats["transfer(address to,uint256 value)"] = format;
    const { entries, descriptors } = candidate;
    candidate.revision = createHash("sha256").update(JSON.stringify({ entries, descriptors })).digest("hex");
    const text = JSON.stringify(candidate);
    await assert.rejects(parseRegistry(text, now), /Invalid registry descriptor/);
    const store = new RegistryStore({
      read: async () => null,
      bundled: async () => fixture("baseline", now - 1000),
      download: async () => ({ status: 200, text }),
      write: async value => { record = value; },
      enabled: async () => true,
      now: () => now,
    });
    await store.refresh();
    assert.equal((await store.lookup(lookup))?.metadata?.owner, "baseline");
    assert.equal(record?.text, fixture("baseline", now - 1000));
  }
});
