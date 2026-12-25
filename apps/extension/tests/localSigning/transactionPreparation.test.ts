import assert from "node:assert/strict";
import test from "node:test";
import { keccak256, parseTransaction, type TransactionSerialized } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { createChromeStorageHarness } from "../helpers/chromeStorageHarness";
import { signAndBroadcastTransaction } from "../../src/chrome/localSigning/transactionSigner";

test("fully specified local sends skip RPC filling but verify the signing network", async t => {
  const harness = createChromeStorageHarness();
  const fetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = fetch; harness.restore(); });
  const key = `0x${"11".repeat(32)}` as const;
  const account = privateKeyToAccount(key);
  const rpc = "https://arbitrum.example";
  const tx = {
    chainId: 42161, from: account.address, to: "0x2222222222222222222222222222222222222222",
    nonce: 0, value: "123", gas: "21000", data: "0x",
  };
  let chainId = "0xa4b1";
  const calls: string[] = [];
  const sent: TransactionSerialized[] = [];
  globalThis.fetch = async (url, init) => {
    assert.equal(new URL(String(url)).origin, rpc);
    const { id, method, params } = JSON.parse(String(init?.body));
    calls.push(method);
    const reply = (result: unknown) => Response.json({ jsonrpc: "2.0", id, result });
    if (method === "eth_chainId") return reply(chainId);
    if (method === "eth_sendRawTransaction") {
      sent.push(params[0]);
      return reply(keccak256(params[0]));
    }
    if (method === "eth_getTransactionCount") return reply("0x4");
    return Response.json({ jsonrpc: "2.0", id, error: { code: -32601, message: "unsupported" } });
  };

  const fees = { maxFeePerGas: "20000000", maxPriorityFeePerGas: "1000000" };
  for (const fee of [fees, { gasPrice: "20000000" }]) {
    calls.length = 0;
    await signAndBroadcastTransaction(key, { ...tx, ...fee }, rpc);
    assert.deepEqual(calls, ["eth_chainId", "eth_sendRawTransaction"]);
    const signed = parseTransaction(sent.at(-1)!);
    assert.equal(signed.chainId, tx.chainId);
    assert.equal(signed.nonce, 0);
    assert.equal(signed.value, 123n);
    assert.equal(signed.gas, 21000n);
    assert.equal(signed.type, "gasPrice" in fee ? "legacy" : "eip1559");
  }

  calls.length = 0;
  await signAndBroadcastTransaction(key, { ...tx, ...fees, nonce: undefined }, rpc);
  assert.ok(calls.includes("eth_getTransactionCount"));
  assert.equal(parseTransaction(sent.at(-1)!).nonce, 4);

  chainId = "0x1";
  calls.length = 0;
  await assert.rejects(signAndBroadcastTransaction(key, { ...tx, ...fees }, rpc), /chain/i);
  assert.deepEqual(calls, ["eth_chainId"]);
  assert.equal(sent.length, 3);
});
