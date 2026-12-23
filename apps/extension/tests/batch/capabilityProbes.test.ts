import assert from "node:assert/strict";
import test from "node:test";
import { ALLOWED_CHAIN_IDS } from "../../src/constants/chainRegistry";
import { KNOWN_CHAIN_IDS } from "../../src/constants/knownChains.generated";
import { getResolvedChains } from "../../src/lib/chains";
import { hasDefaultDelegateForChain, resolveActiveDelegate } from "../../src/utils/delegationResolution";
import { handleWalletGetCapabilities } from "../../src/chrome/batch/batchCapabilities";

const account = {
  type: "privateKey", id: "alice", createdAt: 1,
  address: "0x1111111111111111111111111111111111111111",
} as const;

for (const [name, chainId] of [
  ["Ethereum", 1],
  ["Plasma", 9745],
  ["Arc", 5042],
  ["Arc Testnet", 5042002],
] as const) {
  test(`${name} advertises offline and resolves first-use authorization independently`, async t => {
    const hexId = `0x${chainId.toString(16)}` as const;
    const oldChrome = globalThis.chrome, oldFetch = globalThis.fetch;
    t.after(() => { globalThis.chrome = oldChrome; globalThis.fetch = oldFetch; });
    let hidden = false;
    const rpcUrl = "https://offline.example";
    globalThis.chrome = { storage: {
      sync: { get: async () => ({ networksInfo: { [name]: { chainId, rpcUrl, hidden } } }) },
      local: { get: async () => ({}) },
    } } as unknown as typeof chrome;
    const methods: string[] = [];
    globalThis.fetch = async (_, init) => {
      const { id, method } = JSON.parse(String(init?.body));
      methods.push(method);
      return Response.json({ id, jsonrpc: "2.0", result: "0x" });
    };
    const seed = { ...account, type: "seedPhrase" as const, seedGroupId: "seed", derivationIndex: 0 };
    for (const signer of [account, seed]) {
      assert.deepEqual(await handleWalletGetCapabilities(signer.address, [hexId], signer), {
        [hexId]: { atomic: { status: "supported" }, atomicBatch: { supported: true } },
      });
    }
    hidden = true;
    assert.deepEqual(await handleWalletGetCapabilities(account.address, [hexId], account), {});
    assert.deepEqual(methods, []);
    const resolution = await resolveActiveDelegate({
      accountId: account.id, accountAddress: account.address, chainId, rpcUrl,
    });
    assert.deepEqual(methods, ["eth_getCode"]);
    assert.equal(resolution.source, "default");
    assert.equal(resolution.needsAuthorization, true);
  });
}

test("chainless discovery probes only World Chain on a fresh wallet", async t => {
  const oldChrome = globalThis.chrome, oldFetch = globalThis.fetch;
  t.after(() => { globalThis.chrome = oldChrome; globalThis.fetch = oldFetch; });
  const custom = [...KNOWN_CHAIN_IDS].find(id => !ALLOWED_CHAIN_IDS.has(id));
  assert.ok(custom);
  const networksInfo = {
    Extra: { chainId: custom, rpcUrl: "https://custom.example", isCustom: true },
  };
  globalThis.chrome = { storage: {
    sync: { get: async () => ({ networksInfo }) },
    local: { get: async () => ({}) },
  } } as unknown as typeof chrome;
  const endpoints: string[] = [];
  globalThis.fetch = async (url, init) => {
    endpoints.push(new URL(String(url)).href);
    return Response.json({ id: JSON.parse(String(init?.body)).id, jsonrpc: "2.0", result: "0x" });
  };
  const visible = getResolvedChains(undefined).filter(chain => !chain.hidden);
  const known = visible.filter(chain => hasDefaultDelegateForChain(chain.chainId));
  const world = visible.find(chain => chain.chainId === 480)!;
  const results = await Promise.all([undefined, []].map(ids =>
    handleWalletGetCapabilities(account.address, ids, account)));
  for (const result of results) {
    assert.deepEqual(Object.keys(result).sort(), known.map(chain => "0x" + chain.chainId.toString(16)).sort());
  }
  assert.deepEqual(endpoints, [new URL(world.rpcUrl).href]);
  for (const id of ["0xa86a", "0x144", "0x3e7"] as const) {
    assert.deepEqual(await handleWalletGetCapabilities(account.address, [id], account), {});
  }
  assert.equal(endpoints.length, 1);
});

test("overlapping capability requests share only matching live probes and read each settings snapshot once", async t => {
  const oldChrome = globalThis.chrome, oldFetch = globalThis.fetch;
  t.after(() => { globalThis.chrome = oldChrome; globalThis.fetch = oldFetch; });
  let snapshots = 0, mirrors = 0, hidden = false;
  let rpcUrl = "https://one.example";
  globalThis.chrome = { storage: {
    sync: { get: async () => {
      snapshots++;
      return { networksInfo: { "World Chain": { chainId: 480, rpcUrl, hidden } } };
    } },
    local: { get: async () => { mirrors++; return {}; } },
  } } as unknown as typeof chrome;
  const calls: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let started!: () => void;
  const ready = new Promise<void>(resolve => { started = resolve; });
  const delegate = "0x" + "33".repeat(20);
  let fail = false;
  globalThis.fetch = async (url, init) => {
    const { id, method, params } = JSON.parse(String(init?.body));
    if (method === "eth_call") {
      return Response.json({ id, jsonrpc: "2.0", result: "0x" + "1".padStart(64, "0") });
    }
    assert.equal(method, "eth_getCode");
    if (params[0].toLowerCase() === delegate) {
      return Response.json({ id, jsonrpc: "2.0", result: "0x6000" });
    }
    calls.push(new URL(String(url)).host);
    started();
    await gate;
    return Response.json({ id, jsonrpc: "2.0", ...(fail
      ? { error: { code: -32601, message: "unsupported" } } : { result: "0xef0100" + delegate.slice(2) }) });
  };
  const ask = () => handleWalletGetCapabilities(account.address, ["0x1e0"], account);
  const first = ask(), second = ask();
  await ready;
  rpcUrl = "https://two.example";
  const other = ask();
  const bob = { ...account, id: "bob", address: "0x2222222222222222222222222222222222222222" };
  const distinct = handleWalletGetCapabilities(bob.address, ["0x1e0"], bob);
  release();
  for (const result of await Promise.all([first, second, other, distinct])) {
    assert.equal(result["0x1e0"].atomic.status, "supported");
  }
  assert.deepEqual(calls.sort(), ["one.example", "two.example", "two.example"]);
  assert.equal(snapshots, 4);
  assert.equal(mirrors, 0);
  hidden = true;
  assert.deepEqual(await ask(), {});
  assert.equal(calls.length, 3);
  hidden = false;
  fail = true;
  assert.deepEqual(await ask(), {});
  fail = false;
  assert.equal((await ask())["0x1e0"].atomic.status, "supported");
  assert.equal(calls.length, 5);
});
