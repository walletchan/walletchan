import assert from "node:assert/strict";
import test from "node:test";
import { decodeFunctionData, encodeAbiParameters, parseAbi, zeroAddress } from "viem";
import { isXnsName, resolveXnsAddress } from "../../src/lib/xnsResolution";

test("XNS accepts only two lowercase registry labels and excludes chain-qualified recipients", async () => {
  for (const name of ["a@b", "alice-1@eth", "0xabc@base", "a".repeat(20) + "@" + "b".repeat(20)]) {
    assert.ok(isXnsName(name), name);
  }
  for (const name of ["@eth", "alice@", "Alice@eth", "a@@eth", "-a@eth", "a--b@eth", "a@eth-",
    "alice.eth@base", zeroAddress + "@base", "a@eip155:1", "a@eth#12345678", "a@b.com",
    "a".repeat(21) + "@eth", "a@" + "b".repeat(21)]) {
    assert.equal(isXnsName(name), false, name);
    assert.equal(await resolveXnsAddress(name), null);
  }
});

test("XNS reads the full name from the configured mainnet registry and treats zero as missing", async () => {
  const originalChrome = globalThis.chrome, originalFetch = globalThis.fetch;
  const rpc = "https://xns.example/rpc";
  const address = "0x2222222222222222222222222222222222222222";
  globalThis.chrome = { storage: { sync: { get: async () => ({ networksInfo: {
    Ethereum: { chainId: 1, rpcUrl: rpc },
  } }) } } } as unknown as typeof chrome;
  const seen: string[] = [];
  globalThis.fetch = async (url, init) => {
    assert.equal(String(url), rpc);
    const { id, method, params } = JSON.parse(String(init?.body));
    assert.equal(method, "eth_call");
    assert.equal(params[0].to.toLowerCase(), "0x6e797ba2d3103af167918e71a7e01de40d45f74b");
    const { args } = decodeFunctionData({
      abi: parseAbi(["function getAddress(string) view returns (address)"]), data: params[0].data,
    });
    seen.push(args[0]);
    const result = encodeAbiParameters([{ type: "address" }], [args[0] === "alice@eth" ? address : zeroAddress]);
    return Response.json({ jsonrpc: "2.0", id, result });
  };
  try {
    assert.equal(await resolveXnsAddress("alice@eth"), address);
    assert.equal(await resolveXnsAddress("missing@eth"), null);
    assert.deepEqual(seen, ["alice@eth", "missing@eth"]);
  } finally {
    globalThis.chrome = originalChrome;
    globalThis.fetch = originalFetch;
  }
});
