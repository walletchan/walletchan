import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const canonical = "0x1111111111111111111111111111111111111111";
const custom = "0x2222222222222222222222222222222222222222";
async function harness() {
  const state = { onchain: canonical as string | null, failRpc: false, calls: [] as any[] };
  const signer = { signAuthorization: async (input: unknown) => { state.calls.push(input); return { ...input as object, r: "0x01", s: "0x02", yParity: 0 }; } };
  const mocks: Record<string, unknown> = {
    "../../utils/delegationResolution": { getOnchainDelegate: async () => { if (state.failRpc) throw new Error("RPC unavailable"); return state.onchain; } },
    "../delegatedAuthorityPolicy": { assertAutomaticEip7702AuthorizationAllowed: (target: string) => { if (target !== canonical) throw new Error("custom reauthorization denied"); } },
    "../gasEstimation": { bumpGasForEip7702Auth: (_chain: number, gas: bigint) => gas + 25000n },
    "./signer": { eoaExecutionSigner: () => signer },
  };
  const load = async (file: string) => {
    const source = await readFile(new URL(`../../src/chrome/eoaExecution/${file}.ts`, import.meta.url), "utf8");
    const module = { exports: {} as any };
    const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    runInNewContext(`(function(require,module,exports) { ${code}\n})`)((name: string) => { assert.ok(mocks[name], name); return mocks[name]; }, module, module.exports);
    return module.exports;
  };
  return { state, signer, atomic: await load("authorization"), delegation: await load("delegation") };
}

test("installed delegation skips authorization; canonical repair and RPC failure use nonce plus one", async () => {
  const h = await harness();
  const args = { signer: h.signer, address: custom, chainId: 8453, txNonce: 7, delegate: canonical, needsAuthorization: false, rpcUrl: "test" };
  assert.equal((await h.atomic.prepareAtomicAuthorization(args)).needsAuthorization, false);
  assert.equal(h.state.calls.length, 0);
  for (const failRpc of [false, true]) {
    h.state.onchain = null; h.state.failRpc = failRpc;
    const result = await h.atomic.prepareAtomicAuthorization(args);
    assert.equal(result.authorizationList[0].nonce, 8);
    assert.equal(result.authorizationList[0].chainId, 8453);
  }
  assert.equal(h.state.calls.length, 2);
});

test("custom delegate can be used while installed, but cannot be repaired implicitly", async () => {
  const h = await harness(); h.state.onchain = custom;
  const args = { signer: h.signer, address: canonical, chainId: 1, txNonce: 0, delegate: custom, needsAuthorization: false, rpcUrl: "test" };
  assert.equal((await h.atomic.prepareAtomicAuthorization(args)).needsAuthorization, false);
  await assert.rejects(h.atomic.prepareAtomicAuthorization({ ...args, needsAuthorization: true }), /custom/);
  h.state.onchain = null;
  await assert.rejects(h.atomic.prepareAtomicAuthorization(args), /custom/);
  assert.equal(h.state.calls.length, 0);
});

test("post-approval delegation loss and unavailable RPC prevent broadcast", async () => {
  const h = await harness();
  await h.atomic.assertAtomicDelegateCurrent("test", 1, custom, canonical);
  h.state.onchain = custom;
  await assert.rejects(h.atomic.assertAtomicDelegateCurrent("test", 1, custom, canonical), /changed/);
  h.state.failRpc = true;
  await assert.rejects(h.atomic.assertAtomicDelegateCurrent("test", 1, custom, canonical), /RPC/);
});

test("explicit Set and Revoke retain exact outer fields, gas bump and authority nonce", async () => {
  const h = await harness();
  const tx = { from: canonical, to: canonical, data: "0x", value: "0x0", chainId: 1, nonce: 3, gas: "50000", maxFeePerGas: "123", maxPriorityFeePerGas: "7" };
  assert.equal(await h.delegation.prepareDelegationTransaction(h.signer, tx, undefined), tx);
  for (const [kind, targetDelegate] of [["setDelegate", custom], ["revoke", `0x${"00".repeat(20)}`]]) {
    const result = await h.delegation.prepareDelegationTransaction(h.signer, tx, { kind, targetDelegate });
    assert.equal(result.gas, "0x124f8"); assert.equal(result.maxFeePerGas, "123");
    assert.equal(result.authorizationList[0].contractAddress, targetDelegate);
    assert.equal(result.authorizationList[0].nonce, 4);
    assert.equal(result.value, "0x0"); assert.equal(result.to, canonical);
  }
});

test("a reviewed batch never adds an unreviewed authorization through automatic repair", async () => {
  const h = await harness();
  h.state.onchain = null;
  const input = {
    signer: h.signer, address: custom, chainId: 8453, txNonce: 7, delegate: canonical,
    reviewed: true, needsAuthorization: false, rpcUrl: "test",
  };
  const setup = await h.atomic.prepareAtomicAuthorization(input);
  assert.equal(setup.authorizationList, undefined);
  assert.equal(h.state.calls.length, 0);
  const approved = await h.atomic.prepareAtomicAuthorization({ ...input, needsAuthorization: true });
  assert.equal(approved.authorizationList[0].nonce, 8);
});
