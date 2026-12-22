import { test } from "node:test";
import assert from "node:assert/strict";
import { createPublicClient, getAddress, toHex, type PublicClient } from "viem";
import { secureHttpTransport } from "../../src/chrome/network/rpcClient";
import { snapshotReads } from "../../src/chrome/rescue/snapshotReads";

function balances(rpc: string, size: number) {
  const client = createPublicClient({ cacheTime: 0, transport: secureHttpTransport(rpc, { retryCount: 0 }) });
  const jobs = Array.from({ length: size }, (_, i) => (c: PublicClient) =>
    c.getBalance({ address: getAddress(toHex(i + 1, { size: 20 })), blockNumber: 42n }));
  return snapshotReads(rpc, client, jobs);
}

type Call = { id: number; method: string; params: string[] };
function reply({ id, method, params }: Call) {
  assert.equal(method, "eth_getBalance");
  assert.equal(params[1], "0x2a");
  return { id, jsonrpc: "2.0", result: toHex(BigInt(params[0])) };
}

test("bounded same-endpoint batches correlate out-of-order RPC replies without caching results", async (t) => {
  const rpc = "https://rpc.example/key";
  const lengths: number[] = [];
  t.mock.method(globalThis, "fetch", async (url: URL, init: RequestInit) => {
    assert.equal(String(url), rpc);
    assert.equal(init.redirect, "error");
    assert.equal(init.credentials, "omit");
    const calls = JSON.parse(String(init.body));
    lengths.push(calls.length);
    return Response.json(calls.map(reply).reverse());
  });
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(await balances(rpc, 20), Array.from({ length: 20 }, (_, i) => BigInt(i + 1)));
  }
  assert.deepEqual(lengths, [10, 10, 10, 10]);
});

test("only explicit batch rejection enables bounded singles on that endpoint", async (t) => {
  const rpc = "https://single.example/";
  let batches = 0, singles = 0, active = 0, peak = 0;
  t.mock.method(globalThis, "fetch", async (url: URL, init: RequestInit) => {
    const calls = JSON.parse(String(init.body));
    if (Array.isArray(calls)) {
      batches++;
      if (String(url) !== rpc) return Response.json(calls.map(reply));
      return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32600 } }, { status: 400 });
    }
    assert.equal(String(url), rpc);
    singles++;
    peak = Math.max(peak, ++active);
    await new Promise(resolve => setTimeout(resolve, 5));
    active--;
    return Response.json(reply(calls));
  });
  await balances(rpc, 7);
  await balances(rpc, 3);
  await balances("https://other.example/", 2);
  assert.equal(batches, 2);
  assert.equal(singles, 10);
  assert.equal(peak, 3);
});

test("rate limits, duplicate or missing IDs and partial failures never fan out to singles", async (t) => {
  for (const failure of ["429", "duplicate", "missing", "unmatched", "rpc-error"]) {
    let requests = 0;
    const mock = t.mock.method(globalThis, "fetch", async (_url: URL, init: RequestInit) => {
      requests++;
      const calls = JSON.parse(String(init.body));
      const result = calls.map(reply);
      if (failure === "429") return Response.json({}, { status: 429 });
      if (failure === "duplicate") result[0] = result[1];
      if (failure === "missing") result.pop();
      if (failure === "unmatched") result[0].id = -1;
      if (failure === "rpc-error") result[0] = { id: calls[0].id, error: { code: -32600 } };
      return Response.json(result);
    });
    await assert.rejects(balances("https://errors.example/", 4));
    assert.equal(requests, 1);
    mock.mock.restore();
  }
});
