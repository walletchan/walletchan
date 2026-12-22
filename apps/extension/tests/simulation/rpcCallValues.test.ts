import assert from "node:assert/strict";
import test from "node:test";
import { runEthSimulateV1Calls } from "../../src/chrome/simulation/ethSimulateClient";
import { tryEthSimulateV1 } from "../../src/chrome/gas/batchSimulation";

test("approval projections and batch gas encode eth_simulateV1 values as canonical hex quantities", async t => {
  const originalChrome = globalThis.chrome;
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.chrome = originalChrome; globalThis.fetch = originalFetch; });
  const rpcUrl = "https://rpc.example";
  globalThis.chrome = { storage: { sync: { get: async () => ({
    networksInfo: { Ethereum: { chainId: 1, rpcUrl } },
  }) } } } as unknown as typeof chrome;
  const values: string[][] = [];
  globalThis.fetch = async (_, init) => {
    const { method, params, id } = JSON.parse(String(init?.body));
    assert.equal(method, "eth_simulateV1");
    const calls = params[0].blockStateCalls[0].calls;
    values.push(calls.map((call: { value: string }) => call.value));
    const result = [{ calls: calls.map(() => ({ status: "0x1", gasUsed: "0x5208" })) }];
    return Response.json({ id, jsonrpc: "2.0", result });
  };
  const from = "0x1111111111111111111111111111111111111111";
  const calls = ["0", "10000000000000000", "0x000f", undefined].map(value => ({
    to: from, data: "0xd0e30db0", value,
  }));
  assert.ok(await runEthSimulateV1Calls(calls, from, 1, 123n));
  assert.ok(await tryEthSimulateV1(calls.map(call => ({ ...call, value: call.value ?? "" })), from, 1, rpcUrl));
  const expected = ["0x0", "0x2386f26fc10000", "0xf", "0x0"];
  assert.deepEqual(values, [expected, expected]);
});
