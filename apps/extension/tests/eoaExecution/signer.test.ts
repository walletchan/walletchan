import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as executionPolicy from "../../src/chrome/gridplus/executionPolicy";

async function harness() {
  const calls: any[] = [];
  const mocks: Record<string, unknown> = {
    "../gridplus/executionPolicy": executionPolicy,
    "../localSigner": {
      signTypedData: async (...args: unknown[]) => { calls.push(["local-typed", ...args]); return "0x1234"; },
      signAndBroadcastTransaction: async (...args: unknown[]) => { calls.push(["local-tx", ...args]); return { txHash: "local" }; },
      signEip7702Authorization: async (...args: unknown[]) => { calls.push(["local-auth", ...args]); return {}; },
    },
    "../gridplus/signing": {
      signGridPlusTypedDataForAccount: async (input: unknown) => { calls.push(["device-typed", input]); return "0x1234"; },
      signAndBroadcastGridPlusTransaction: async (input: unknown) => { calls.push(["device-tx", input]); return { txHash: "device" }; },
      signGridPlusAuthorization: async (input: unknown) => { calls.push(["device-auth", input]); return {}; },
    },
    "../gridplus/client": { withGridPlusClient: async (input: unknown) => { calls.push(["pairing", input]); }, ensureGridPlusSigningSession: async () => { calls.push(["session"]); } },
    "../gridplus/repository": { gridPlusSigningEpoch: () => "epoch-1" },
    "../batch/batchLocalKeyRecovery": { resolveLocalBatchPrivateKey: async (id: string) => { calls.push(["local-key", id]); return { ok: true, privateKey: "0x1234" }; } },
  };
  const source = await readFile(new URL("../../src/chrome/eoaExecution/signer.ts", import.meta.url), "utf8");
  const module = { exports: {} as any };
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  runInNewContext(`(function(require,module,exports) { ${code}\n})`)((name: string) => { assert.ok(mocks[name], name); return mocks[name]; }, module, module.exports);
  return { module: module.exports, calls };
}

test("private-key and seed adapters retain the same signers, gas fields and final callback", async () => {
  for (const type of ["privateKey", "seedPhrase"]) {
    const h = await harness(); const account = { id: type, type };
    const signer = await h.module.resolveEoaExecutionSigner(account, "", "operation");
    const tx = { chainId: 1, nonce: 7, gas: "123", maxFeePerGas: "456" };
    const guard = async () => undefined;
    await signer.signAndBroadcast(tx, "rpc", undefined, guard);
    assert.deepEqual(h.calls[0], ["local-key", type]);
    assert.deepEqual(h.calls[1].slice(0, 5), ["local-tx", "0x1234", tx, "rpc", undefined]);
    assert.equal(typeof h.calls[1][5], "function");
    await h.calls[1][5]({});
  }
});

test("GridPlus never resolves a local key and pins one epoch and account across both approvals", async () => {
  const h = await harness(); const account = { id: "device", type: "gridplus" };
  const signer = await h.module.resolveEoaExecutionSigner(account, "", "operation");
  const authorization = { contractAddress: "0x1234", chainId: 1, nonce: 8 };
  await signer.signAuthorization(authorization);
  await signer.signAndBroadcast({ chainId: 1, nonce: 7 });
  assert.deepEqual(h.calls.map((c) => c[0]), ["session", "device-auth", "device-tx"]);
  for (const call of h.calls.slice(1)) { assert.equal(call[1].expectedEpoch, "epoch-1"); assert.equal(call[1].account, account); }
  assert.throws(() => signer.signAndBroadcast({ chainId: 1 }), /reserved/);
});

test("asynchronous GridPlus batches check pairing before leaving review without signing", async () => {
  const h = await harness();
  const account = { id: "device", type: "gridplus" };
  await h.module.resolveEoaExecutionSigner(account, "", "batch", { checkPairing: true });
  assert.deepEqual(h.calls.map((call) => call[0]), ["session", "pairing"]);
  assert.equal(h.calls[1][1].account, account);
  assert.equal(h.calls[1][1].expectedEpoch, "epoch-1");
});

test("unsupported signer types cannot resolve an EOA execution adapter", async () => {
  const h = await harness();
  for (const type of ["bankr", "ledger", "trezor", "safe", "impersonator"]) await assert.rejects(h.module.resolveEoaExecutionSigner({ type }, "", "operation"), /does not support/);
  assert.equal(h.calls.length, 0);
});

for (const type of ["privateKey", "seedPhrase", "gridplus"]) {
  test(`${type} internal typed data uses its signer without exporting device keys`, async () => {
    const h = await harness();
    const account = { id: type, type };
    const signer = await h.module.resolveEoaExecutionSigner(account, "", "internal-operation");
    const typedData = { primaryType: "UserOperation", message: { nonce: 7n } };
    assert.equal(await signer.signTypedData(typedData, 8453), "0x1234");
    if (type === "gridplus") {
      assert.deepEqual(h.calls.map(c => c[0]), ["session", "device-typed"]);
      assert.equal(h.calls[1][1].expectedEpoch, "epoch-1");
      assert.equal(h.calls[1][1].account, account);
      assert.equal(h.calls[1][1].typedData, typedData);
    } else {
      assert.deepEqual(h.calls[1], ["local-typed", "0x1234", typedData, 8453]);
    }
  });
}
