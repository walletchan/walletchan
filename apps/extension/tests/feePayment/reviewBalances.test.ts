import assert from "node:assert/strict";
import test from "node:test";
import { encodeAbiParameters, toHex } from "viem";
import { getInternalSwapFeePaymentOptions } from "../../src/chrome/feePayment/capabilities";
import { getFeeTokenBalancesAtRpc } from "../../src/chrome/feePayment/chainState";
import { getPimlicoFeeTokens } from "../../src/chrome/feePayment/tokens";

const rpc = "https://balances.example";
const owner = "0x1111111111111111111111111111111111111111";
const tokens = getPimlicoFeeTokens(1).map(token => token.address);

test("fee choices use one call, retry only broken results, and never multiply rate limits", async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const requests: string[] = [];
  let mode = "ok";
  globalThis.fetch = async (_, init) => {
    const { id, params: [tx] } = JSON.parse(String(init?.body));
    const selector = tx.data.slice(0, 10);
    requests.push(selector);
    if (mode === "limited") return new Response("busy", { status: 429 });
    const result = selector === "0x70a08231" ? toHex(100n, { size: 32 })
      : mode === "no-contract" ? "0x" : encodeAbiParameters(
        [{ type: "tuple[]", components: [{ type: "bool" }, { type: "bytes" }] }],
        [tokens.map((_, i) => mode === "partial" && i === 1
          ? [false, "0x"] as const : [true, toHex(BigInt(i), { size: 32 })] as const)],
      );
    return Response.json({ jsonrpc: "2.0", id, result });
  };
  const read = () => getFeeTokenBalancesAtRpc(rpc, tokens, owner);
  assert.deepEqual(await read(), [0n, 1n, 2n, 3n, 4n]);
  assert.deepEqual(requests.splice(0), ["0x82ad56cb"]);
  mode = "partial";
  assert.deepEqual(await read(), [0n, 100n, 2n, 3n, 4n]);
  assert.deepEqual(requests.splice(0), ["0x82ad56cb", "0x70a08231"]);
  mode = "no-contract";
  assert.deepEqual(await read(), tokens.map(() => 100n));
  assert.deepEqual(requests.splice(0), ["0x82ad56cb", ...tokens.map(() => "0x70a08231")]);
  assert.deepEqual(await getFeeTokenBalancesAtRpc(rpc, [tokens[0]], owner), [100n]);
  assert.deepEqual(requests.splice(0), ["0x70a08231"]);
  mode = "limited";
  assert.deepEqual(await read(), tokens.map(() => undefined));
  assert.deepEqual(requests, ["0x82ad56cb"]);
});

test("review skips fee delegation only when balances are all zero and rechecks before offering funded tokens", async t => {
  const oldChrome = globalThis.chrome, oldFetch = globalThis.fetch;
  t.after(() => { globalThis.chrome = oldChrome; globalThis.fetch = oldFetch; });
  globalThis.chrome = { storage: {
    sync: { get: async () => ({ networksInfo: { Ethereum: { chainId: 1, rpcUrl: rpc } } }) },
    local: { get: async () => ({ accounts: [{ id: "alice", address: owner, type: "privateKey" }] }) },
  } } as unknown as typeof chrome;
  let funded = false, code = "0x";
  const methods: string[] = [];
  globalThis.fetch = async (_, init) => {
    const { method, id } = JSON.parse(String(init?.body));
    methods.push(method);
    const result = method === "eth_getCode" ? code : encodeAbiParameters(
      [{ type: "tuple[]", components: [{ type: "bool" }, { type: "bytes" }] }],
      [tokens.map((_, i) => [true, toHex(funded && i === 0 ? 123n : 0n, { size: 32 })] as const)],
    );
    return Response.json({ id, jsonrpc: "2.0", result });
  };
  const options = async () => {
    const review = await getInternalSwapFeePaymentOptions("alice", { chainId: 1, calls: [{ to: owner }] });
    if (!review.success) assert.fail(review.error);
    return review.options;
  };
  const unfunded = await options();
  assert.deepEqual(unfunded.map(item => item.id), ["native", ...tokens]);
  assert.equal(unfunded[0].available, true);
  assert.ok(unfunded.slice(1).every(item => !item.available && item.balance === "0"));
  assert.deepEqual(methods.splice(0), ["eth_call"]);
  funded = true;
  const available = await options();
  assert.deepEqual(available.map(item => item.id), ["native", ...tokens]);
  assert.equal(available[1].balance, "123");
  assert.equal(available[1].available, true);
  assert.equal(available[1].oneTimeUpgrade, true);
  assert.deepEqual(methods.splice(0), ["eth_call", "eth_getCode"]);
  code = "0xef0100" + "22".repeat(20);
  assert.equal((await options())[1].available, false);
  assert.deepEqual(methods, ["eth_call", "eth_getCode"]);
});
