import assert from "node:assert/strict";
import test from "node:test";
import { encodeAbiParameters, toHex } from "viem";
import { fetchTokenInfo } from "../../src/chrome/swap/tokenInfo";
import { getPimlicoFeeTokens } from "../../src/chrome/feePayment/tokens";

test("catalog metadata takes one read, missing Multicall3 falls back, unknown contracts keep direct calls", async t => {
  const oldChrome = globalThis.chrome, oldFetch = globalThis.fetch;
  t.after(() => { globalThis.chrome = oldChrome; globalThis.fetch = oldFetch; });
  globalThis.chrome = { storage: {
    sync: { get: async () => ({ networksInfo: { Ethereum: { chainId: 1, rpcUrl: "https://metadata.example" } } }) },
    local: { get: async () => ({}), set: async () => {} },
  } } as unknown as typeof chrome;
  const responses = new Map([
    ["0x06fdde03", encodeAbiParameters([{ type: "string" }], ["USD Coin"])],
    ["0x95d89b41", encodeAbiParameters([{ type: "string" }], ["USDC"])],
    ["0x313ce567", toHex(6, { size: 32 })],
  ]);
  let mode = "ok";
  const seen: string[] = [];
  globalThis.fetch = async (_, init) => {
    const { id, params: [tx] } = JSON.parse(String(init?.body));
    const selector = tx.data.slice(0, 10);
    seen.push(selector);
    if (mode === "limited") return new Response("busy", { status: 429 });
    const result = responses.get(selector) ?? (mode === "absent" ? "0x" :
      encodeAbiParameters([{ type: "tuple[]", components: [{ type: "bool" }, { type: "bytes" }] }],
        [[...responses.values()].map(value => [true, value] as const)]));
    return Response.json({ id, jsonrpc: "2.0", result });
  };
  const token = getPimlicoFeeTokens(1)[0].address;
  const expected = { name: "USD Coin", symbol: "USDC", decimals: 6 };
  assert.deepEqual(await fetchTokenInfo(token.toLowerCase(), 1), expected);
  assert.deepEqual(seen.splice(0), ["0x82ad56cb"]);
  mode = "absent";
  assert.deepEqual(await fetchTokenInfo(token, 1), expected);
  assert.deepEqual(seen.splice(0), ["0x82ad56cb", ...responses.keys()]);
  assert.deepEqual(await fetchTokenInfo("0x1111111111111111111111111111111111111111", 1), expected);
  assert.deepEqual(seen.splice(0), [...responses.keys()]);
  mode = "limited";
  assert.equal(await fetchTokenInfo(token, 1), null);
  assert.deepEqual(seen, ["0x82ad56cb"]);
});
