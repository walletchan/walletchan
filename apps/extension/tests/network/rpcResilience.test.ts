import test from "node:test";
import assert from "node:assert/strict";
import { createPublicClient } from "viem";
import { ETHEREUM_PRIMARY_RPC as primary, ETHEREUM_BACKUP_RPC as backup } from "../../src/constants/externalUrls";
import { normalizeNetworksInfo } from "../../src/lib/chains";
import { builtInRpcUpdate } from "../../src/chrome/network/networkRpcMutation";
import { RpcScheduler } from "../../src/chrome/network/rpcScheduler";
import { fetchRpcResult, secureHttpTransport } from "../../src/chrome/network/rpcClient";
import { fetchOnchainBalances } from "../../src/chrome/portfolio/onchainBalances";

const walletRead = { chainId: 1, priority: "review" } as const;
const address = "0x1111111111111111111111111111111111111111";

test("only old shipped Ethereum defaults migrate, explicit selections and opt-outs survive", () => {
  const current = normalizeNetworksInfo(undefined).Ethereum;
  assert.equal(current.rpcUrl, primary);
  for (const rpcUrl of [backup, backup + "/", backup + "/project", backup + "?key=x", "https://private.example"]) {
    const { Ethereum } = normalizeNetworksInfo({ Ethereum: { chainId: 1, rpcUrl, hidden: true } });
    assert.equal(Ethereum.rpcUrl, [backup, backup + "/"].includes(rpcUrl) ? primary : rpcUrl);
    assert.equal(Ethereum.hidden, true);
  }
  const pin = builtInRpcUpdate(current, { ...current, rpcUrl: backup }, {}, undefined);
  assert.equal(normalizeNetworksInfo({ Ethereum: pin }).Ethereum.rpcUrl, backup);
  const off = builtInRpcUpdate(current, current, { rpcOnly: true }, undefined);
  assert.equal(normalizeNetworksInfo({ Ethereum: off }).Ethereum.rpcOnly, true);
  assert.equal(builtInRpcUpdate(off, off, {}, undefined).rpcOnly, true);
  assert.equal(builtInRpcUpdate(off, off, { rpcOnly: false }, undefined).rpcOnly, undefined);
});

test("bursts queue, urgent work overtakes pending portfolio jobs, aborts and deadlines never fetch", async () => {
  const scheduler = new RpcScheduler();
  const url = new URL(primary);
  const calls: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const jobs = Array.from({ length: 5 }, () => scheduler.run(url, "portfolio", 2000, async () => {
    calls.push("balance"); await gate;
  }));
  const critical = scheduler.run(url, "critical", 2000, async () => { calls.push("nonce"); });
  const controller = new AbortController();
  const cancelled = scheduler.run(url, "review", 500, async () => assert.fail(), controller.signal);
  controller.abort();
  await assert.rejects(cancelled, /abort/i);
  await assert.rejects(scheduler.run(url, "review", 10, async () => assert.fail()), /timed out/);
  assert.equal(calls.length, 4);
  release();
  await Promise.all([...jobs, critical]);
  assert.deepEqual(calls.slice(4), ["nonce", "balance"]);
});

test("viem coalesces identical in-flight reads, never sequential reads or writes", async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json({ jsonrpc: "2.0", id: 1, result: "0x5" }); };
  const client = createPublicClient({ transport: secureHttpTransport("https://custom.example", { retryCount: 0 }, walletRead) });
  await Promise.all(Array.from({ length: 8 }, () => client.getBalance({ address })));
  assert.equal(calls, 1);
  await client.getBalance({ address });
  assert.equal(calls, 2);
  await Promise.all([1, 2].map(() => client.request({ method: "eth_sendRawTransaction", params: ["0xab"] })));
  assert.equal(calls, 4);
});

test("fallback stays inside the read allowlist, respects settings, reverts and cooldown", async t => {
  const original = globalThis.fetch, chrome = globalThis.chrome;
  t.after(() => { globalThis.fetch = original; globalThis.chrome = chrome; });
  let rpcOnly = false;
  globalThis.chrome = { storage: { sync: { get: async () => ({
    networksInfo: { Ethereum: { chainId: 1, rpcUrl: primary, rpcOnly } },
  }) } } } as unknown as typeof chrome;
  const calls: string[] = [];
  let revert = true;
  globalThis.fetch = async (url, init) => {
    calls.push(new URL(String(url)).origin);
    assert.equal(init?.credentials, "omit");
    assert.equal(init?.redirect, "error");
    if (revert) return Response.json({ error: { code: 3, message: "execution reverted" } });
    if (String(url).startsWith(primary)) return new Response("busy", { status: 429, headers: { "retry-after": "30" } });
    return Response.json({ jsonrpc: "2.0", id: 1, result: "0x5" });
  };
  const read = () => fetchRpcResult(primary, "eth_call", [{}], { walletRead });
  await assert.rejects(read(), /reverted/);
  assert.deepEqual(calls.splice(0), [primary]);
  revert = false;
  for (const method of ["eth_sendRawTransaction", "eth_getTransactionCount", "debug_traceCall"]) {
    await assert.rejects(fetchRpcResult(primary, method, [], { walletRead }), /429/);
  }
  await assert.rejects(fetchRpcResult(primary, "eth_call", []), /429/);
  assert.deepEqual(calls.splice(0), Array(4).fill(primary));
  const client = createPublicClient({ transport: secureHttpTransport(primary, { retryCount: 0 }, walletRead) });
  assert.equal(await client.getBalance({ address }), 5n);
  assert.deepEqual(calls.splice(0), [primary, backup]);
  assert.equal(await read(), "0x5");
  assert.deepEqual(calls.splice(0), [backup]);
  rpcOnly = true;
  await assert.rejects(read());
  assert.ok(!calls.includes(backup));
});

test("transport failure of a portfolio multicall cannot fan out into direct per-token calls", async t => {
  const original = globalThis.fetch, chrome = globalThis.chrome;
  t.after(() => { globalThis.fetch = original; globalThis.chrome = chrome; });
  globalThis.chrome = { storage: { sync: { get: async () => ({
    networksInfo: { Ethereum: { chainId: 1, rpcUrl: "https://custom.example" } },
  }) } } } as unknown as typeof chrome;
  let count = 0;
  globalThis.fetch = async () => { count++; return new Response("busy", { status: 503 }); };
  const tokens = ["native", address].map(contractAddress => ({
    chainId: 1, symbol: "ETH", name: "Ether", contractAddress, decimals: 18,
    balance: "1", balanceFormatted: "1", priceUsd: 1, valueUsd: 1,
  }));
  const result = await fetchOnchainBalances(address, tokens);
  assert.equal(count, 1);
  assert.deepEqual(result.rpcHealth.unhealthyChainIds, [1]);
  assert.equal(result.verifiedTokenKeys.size, 0);
});

test("custom Ethereum RPCs never share balances and real zero stays distinct from unavailable", async t => {
  const oldFetch = globalThis.fetch, oldChrome = globalThis.chrome;
  t.after(() => { globalThis.fetch = oldFetch; globalThis.chrome = oldChrome; });
  const rpcUrl = "https://custom.ethereum.example";
  globalThis.chrome = { storage: { sync: { get: async () => ({
    networksInfo: { Ethereum: { chainId: 1, rpcUrl } },
  }) }, local: { get: async () => ({}) } } } as unknown as typeof chrome;
  const { estimateGas } = await import("../../src/chrome/gas/singleEstimator");
  const { estimateBatchGasSequential } = await import("../../src/chrome/gas/batchEstimator");
  let fail = "eth_getBalance";
  const hosts = new Set<string>();
  globalThis.fetch = async (url, init) => {
    if (!init?.body) return Response.json({});
    hosts.add(new URL(String(url)).origin);
    const { method, id } = JSON.parse(String(init.body));
    if (method === fail) return new Response("busy", { status: 503 });
    return Response.json({ id, jsonrpc: "2.0", result: method === "eth_getBlockByNumber" ? null : method === "eth_getBalance" ? "0x0" : "0x100" });
  };
  const single = () => estimateGas({ from: address, to: address, chainId: 1, gas: "0x5208" }, address);
  await assert.rejects(single());
  await assert.rejects(estimateBatchGasSequential([{ to: address, data: "0x", value: "0x0" }], address, 1));
  fail = "eth_gasPrice";
  await assert.rejects(single());
  fail = "";
  const result = await single();
  assert.equal(result.accountBalance, "0");
  assert.equal(result.insufficientBalance, true);
  assert.deepEqual([...hosts], [rpcUrl]);
});

test("review heights join only an outstanding matching latest header and fall back on bad data", async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const calls: string[] = [];
  let number = "0x2a";
  globalThis.fetch = async (_, init) => {
    const { method, id } = JSON.parse(String(init?.body));
    calls.push(method);
    return Response.json({ id, jsonrpc: "2.0", result: method === "eth_blockNumber" ? "0x2b" : { number } });
  };
  const create = (chainId = 1) => createPublicClient({
    cacheTime: 0, transport: secureHttpTransport("https://height.example", { retryCount: 0 }, { chainId, priority: "review" }),
  });
  const gas = create(), simulation = create();
  const header = (block = "latest") => gas.request({ method: "eth_getBlockByNumber", params: [block as "latest", false] });
  const heights = () => Promise.all([simulation.getBlockNumber(), create().getBlockNumber()]);
  assert.deepEqual((await Promise.all([header(), heights()]))[1], [42n, 42n]);
  assert.deepEqual(calls.splice(0), ["eth_getBlockByNumber"]);
  assert.equal(await simulation.getBlockNumber(), 43n);
  assert.deepEqual(calls.splice(0), ["eth_blockNumber"]);
  for (const [block, chain] of [["pending", 1], ["0x29", 1], ["latest", 10], ["latest", 1]] as const) {
    if (chain === 1 && block === "latest") number = "0x00";
    assert.equal((await Promise.all([header(block), create(chain).getBlockNumber()]))[1], 43n);
    assert.deepEqual(calls.splice(0), ["eth_getBlockByNumber", "eth_blockNumber"]);
  }
});
