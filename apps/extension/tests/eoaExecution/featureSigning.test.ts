import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as viem from "viem";

const address = "0x1111111111111111111111111111111111111111";
const official = "0x63c0c19a282a1B52b07dD5a65b58948A07DAE32B";
async function harness() {
  const state = { epoch: "initial", calls: [] as any[] };
  const typed = { primaryType: "UserOperation", domain: { chainId: 8453 }, message: { nonce: 7n } };
  const deviceSigner = {
    signTypedData: async (...args: unknown[]) => { state.calls.push(["device", ...args]); return "0x1234"; },
    signAuthorization: async (input: any) => {
      state.calls.push(["authorization", input]);
      return { address: input.contractAddress, chainId: input.chainId, nonce: input.nonce, r: `0x${"11".repeat(32)}`, s: `0x${"22".repeat(32)}`, yParity: 0 };
    },
  };
  const mocks: Record<string, unknown> = {
    "@/chrome/rescue/policy": { rescueOnly: "Use Rescue funds" },
    viem,
    "../hardware/accountCapabilities": { hasAccountTypeCapability: () => true },
    "../gridplus/repository": { gridPlusSigningEpoch: () => { if (state.epoch === "locked") throw new Error("Locked"); return state.epoch; } },
    "../eoaExecution/signer": { resolveEoaExecutionSigner: async () => deviceSigner, eoaExecutionSigner: (value: unknown) => value },
    "../delegatedAuthorityPolicy": { assertAutomaticEip7702AuthorizationAllowed: (target: string) => assert.equal(target, official) },
    "./constants": { WALLETCHAN_OFFICIAL_DELEGATE: official },
    "../bankr/signing": { signMessageViaApi: async (...args: unknown[]) => { state.calls.push(["bankr", ...args]); return { signature: "0xabcd" }; } },
    "./userOperation": { getUserOperationTypedData: () => typed, signMetaMaskUserOperation: async (...args: unknown[]) => { state.calls.push(["local", ...args]); return "0x5678"; } },
  };
  async function load(file: string) {
    const source = await readFile(new URL(`../../src/chrome/feePayment/${file}.ts`, import.meta.url), "utf8");
    const mod = { exports: {} as any };
    const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    runInNewContext(`(function(require,module,exports){${code}\n})`)((name: string) => { assert.ok(mocks[name], name); return mocks[name]; }, mod, mod.exports);
    return mod.exports;
  }
  return { state, typed, deviceSigner, signing: await load("signing"), authorization: await load("authorization") };
}

test("token-gas authorization preserves bundler nonce and uses the device adapter", async () => {
  const h = await harness();
  const authorization = await h.authorization.signFeePaymentEip7702Authorization(h.deviceSigner, { chainId: 8453, currentEoaNonce: 7 });
  assert.equal(authorization.nonce, "0x7"); // bundler sends the outer tx: no nonce + 1
  assert.equal(h.state.calls[0][1].contractAddress, official);
  assert.equal(h.state.calls[0][1].nonce, 7);
});

test("Lattice UserOperation signing retains the shared signer and rejects a changed sender", async () => {
  const h = await harness();
  const signer = await h.signing.resolveGridPlusFeePaymentSigner({ type: "gridplus", id: "lattice", address }, "", "fee-operation");
  assert.equal(signer.eoaSigner, h.deviceSigner);
  assert.equal(await h.signing.signPreparedUserOperation(signer, { sender: address }, 8453), "0x1234");
  assert.equal(h.state.calls[0][1], h.typed);
  await assert.rejects(h.signing.signPreparedUserOperation(signer, { sender: official }, 8453), /no longer matches/);
  assert.equal(h.state.calls.length, 1);
  h.signing.assertFeePaymentSignerCurrent(signer);
  h.state.epoch = "repaired";
  assert.throws(() => h.signing.assertFeePaymentSignerCurrent(signer), /session changed/);
  h.state.epoch = "locked";
  assert.throws(() => h.signing.assertFeePaymentSignerCurrent(signer), /Locked/);
});

for (const type of ["privateKey", "seedPhrase", "bankr"]) {
  test(`${type} UserOperation signing retains its existing transport`, async () => {
    const h = await harness();
    const signer = { account: { type, address }, ...(type === "bankr" ? { apiKey: "api" } : { privateKey: "0x01" }) };
    await h.signing.signPreparedUserOperation(signer, { sender: address }, 8453);
    assert.equal(h.state.calls[0][0], type === "bankr" ? "bankr" : "local");
  });
}
