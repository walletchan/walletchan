import assert from "node:assert/strict";
import test from "node:test";
import { resolveSigningChain, stripPreparedContext } from "../../src/chrome/hardware/transactionPreparation";
import { VIEM_CHAINS } from "../../src/constants/chainRegistry";
import { createChromeStorageHarness } from "../helpers/chromeStorageHarness";

test("signing keeps built-in chain configuration with an RPC override and honors custom networks", async (t) => {
  const rpcUrl = "https://override.invalid";
  const nativeCurrency = { name: "Credit", symbol: "CR", decimals: 6 };
  const custom = { chainId: 9090909, rpcUrl: "https://rpc.invalid", nativeCurrency, explorer: "https://explorer.example" };
  const storage = createChromeStorageHarness({
    sync: { networksInfo: { Base: { chainId: 8453, rpcUrl }, Custom: custom } },
  });
  t.after(storage.restore);

  const base = await resolveSigningChain(8453);
  assert.equal(base.chain, VIEM_CHAINS[8453]);
  assert.equal(base.rpcUrl, rpcUrl);
  const resolved = await resolveSigningChain(custom.chainId);
  assert.equal(resolved.chain.name, "Custom");
  assert.equal(resolved.chain.id, custom.chainId);
  assert.equal(resolved.rpcUrl, custom.rpcUrl);
  assert.deepEqual(resolved.chain.nativeCurrency, nativeCurrency);
  assert.equal(resolved.chain.blockExplorers?.default.url, custom.explorer);
  await assert.rejects(resolveSigningChain(9090910), /No RPC URL configured for chain 9090910/);
});

test("stripping client context leaves the signed fields and original request intact", () => {
  const fields = { chainId: 8453, nonce: 0, gas: 21000n, value: 0n, data: "0x", maxFeePerGas: 5n };
  const prepared = Object.freeze({ ...fields, account: {}, chain: VIEM_CHAINS[8453], from: "sender" });
  assert.deepEqual(stripPreparedContext(prepared), fields);
});
