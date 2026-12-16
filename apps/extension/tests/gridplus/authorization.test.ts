import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as executionPolicy from "../../src/chrome/gridplus/executionPolicy";
import * as viem from "viem";
import * as viemUtils from "viem/utils";
import * as viemActions from "viem/actions";
import { hashAuthorization, recoverAuthorizationAddress } from "viem/utils";
import { privateKeyToAccount } from "viem/accounts";
import * as authorization from "../../src/chrome/gridplus/authorization";
import * as verification from "../../src/chrome/gridplus/verification";
import * as decoder from "../../src/chrome/gridplus/decoder";

const signer = privateKeyToAccount(`0x${"01".repeat(32)}`);
const delegate = "0x1111111111111111111111111111111111111111";
const input = { contractAddress: delegate, chainId: 1, nonce: 1 } as const;

export async function load(relative: string, mocks: Record<string, unknown>) {
  const source = await readFile(new URL(relative, import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} as any };
  runInNewContext(`(function(require,module,exports) { ${code}\n})`)((name: string) => {
    assert.ok(mocks[name], `unexpected dependency ${name}`); return mocks[name];
  }, module, module.exports);
  return module.exports;
}

test("authorization preimages match independent viem vectors, including zero and large nonces", async () => {
  for (const chainId of [1, 8453, 31337]) for (const nonce of [0, 1, 127, 128, 65536, Number.MAX_SAFE_INTEGER]) {
    const auth = { ...input, chainId, nonce };
    const payload = authorization.gridPlusAuthorizationPayload(auth);
    assert.equal(viem.keccak256(payload), hashAuthorization({ address: delegate, chainId, nonce }));
    authorization.validateGridPlusAuthorizationPayload(payload);
    const sig = viem.parseSignature(await signer.sign({ hash: viem.keccak256(payload) }));
    const verified = await authorization.verifyGridPlusAuthorization(auth, sig, signer.address);
    assert.equal((await recoverAuthorizationAddress({ authorization: verified })).toLowerCase(), signer.address.toLowerCase());
    for (const changed of [{ chainId: chainId + 1 }, { nonce: nonce - 1 }, { contractAddress: viem.zeroAddress }]) {
      await assert.rejects(authorization.verifyGridPlusAuthorization({ ...auth, ...changed }, sig, signer.address));
    }
  }
});

test("chain-zero, malformed fields, noncanonical RLP and insufficient firmware fail closed", () => {
  for (const changed of [{ chainId: 0 }, { chainId: -1 }, { chainId: NaN }, { nonce: -1 }, { nonce: 1.5 }, { nonce: Number.MAX_SAFE_INTEGER + 1 }, { contractAddress: "0x1234" }]) {
    assert.throws(() => authorization.gridPlusAuthorizationPayload({ ...input, ...changed } as any));
  }
  for (const payload of ["0x", "0x05", "0x06c0", "0x05c0", `0x05${viem.toRlp(["0x0001", delegate, "0x01"]).slice(2)}`]) {
    assert.throws(() => authorization.validateGridPlusAuthorizationPayload(payload as viem.Hex));
  }
  for (const fw of [undefined, {}, { major: 0, minor: 18, fix: 8 }, { major: 0, minor: 17, fix: 99 }, { major: 0, minor: "18", fix: 9 }]) {
    assert.throws(() => authorization.assertGridPlus7702Firmware(fw as any));
  }
  for (const fw of [{ major: 0, minor: 18, fix: 9 }, { major: 0, minor: 19, fix: 0 }, { major: 1, minor: 0, fix: 0 }]) authorization.assertGridPlus7702Firmware(fw);
});

async function harness() {
  const state = { prompts: [] as any[], broadcast: [] as viem.Hex[], revoked: false, nonce: "0x0", firmware: { major: 0, minor: 18, fix: 9 }, alterSignature: false, onGuard: undefined as (() => void) | undefined };
  const guard = async () => { state.onGuard?.(); if (state.revoked) throw new Error("revoked"); };
  const device = { getFwVersion: () => state.firmware, async sign(request: any) {
    state.prompts.push(request);
    return { sig: viem.parseSignature(await signer.sign({ hash: state.alterSignature ? viem.keccak256("0x01") : viem.keccak256(request.data.payload) })) };
  } };
  const module = await load("../../src/chrome/gridplus/signing.ts", {
    "./executionPolicy": executionPolicy,
    viem: { ...viem, createWalletClient: () => ({ prepareTransactionRequest: async (tx: any) => ({ ...tx, account: undefined, chain: undefined,
      type: tx.type || "eip1559", chainId: 1, gas: tx.gas || 100000n, maxFeePerGas: tx.maxFeePerGas || 2n, maxPriorityFeePerGas: tx.maxPriorityFeePerGas || 1n }), request: async () => state.nonce }) },
    "viem/utils": viemUtils, "viem/actions": viemActions,
    "../../constants/chainRegistry": { RPC_URLS: { 1: "unused" }, VIEM_CHAINS: { 1: {} } },
    "../../lib/chains": { getStoredResolvedChainById: async () => null },
    "../localSigner": { broadcastSerializedTransaction: async (_client: unknown, bytes: viem.Hex) => { state.broadcast.push(bytes); return { txHash: viem.keccak256(bytes) }; } },
    "./client": { withGridPlusClient: async (_input: unknown, work: (...args: any[]) => unknown) => { await guard(); return work(device, guard, () => { if (state.revoked) throw new Error("revoked"); }); } },
    "./sdk": { gridPlusSdk: { signing: { CURVES: { SECP256K1: 0 }, HASHES: { KECCAK256: 1 }, ENCODINGS: { EVM: 4, EIP7702_AUTH: 6, EIP7702_AUTH_LIST: 7 } } } },
    "./derivation": { gridPlusPathIndices: () => [1] }, "./verification": verification, "./decoder": decoder, "./authorization": authorization,
    "../../lib/decoder/fetchAbi": { fetchContractAbi: async () => ({}) },
  });
  const account = { address: signer.address };
  const signAuthorization = () => module.signGridPlusAuthorization({ opId: "test", account, authorization: input });
  const signTransaction = (auth?: viem.SignedAuthorization, beforeBroadcast?: (...args: any[]) => Promise<void | (() => void)>) => module.signAndBroadcastGridPlusTransaction({ opId: "test", account,
    tx: { from: signer.address, to: signer.address, chainId: 1, nonce: 0, data: "0x", value: "0x0", ...(auth ? { type: "eip7702", authorizationList: [auth] } : {}) }, beforeBroadcast });
  return { state, signAuthorization, signTransaction };
}

test("authorization and exact type-4 bytes use dedicated device encodings and normal broadcast", async () => {
  const h = await harness(); const auth = await h.signAuthorization(); await h.signTransaction(auth);
  assert.deepEqual(h.state.prompts.map((p) => p.data.encodingType), [6, 7]);
  const bytes = h.state.broadcast[0];
  assert.equal((await viem.recoverTransactionAddress({ serializedTransaction: bytes })).toLowerCase(), signer.address.toLowerCase());
  const tx = viem.parseTransaction(bytes);
  assert.equal(tx.type, "eip7702"); assert.deepEqual(tx.authorizationList?.map(({ address, chainId, nonce, r, s, yParity }) => ({ address, chainId, nonce, r, s, yParity })), [auth]);
});

test("old firmware, wrong signatures, changed authorization and stale nonce never broadcast", async () => {
  const old = await harness(); old.state.firmware.fix = 8;
  await assert.rejects(old.signAuthorization(), /firmware/); assert.equal(old.state.prompts.length, 0);
  const wrong = await harness(); wrong.state.alterSignature = true;
  await assert.rejects(wrong.signAuthorization(), /different wallet or payload/);
  const changed = await harness(); const auth = await changed.signAuthorization();
  await assert.rejects(changed.signTransaction({ ...auth, chainId: 2 }), /does not match/);
  await assert.rejects(changed.signTransaction({ ...auth, nonce: 2 }), /does not match/); assert.equal(changed.state.prompts.length, 1);
  const stale = await harness(); stale.state.nonce = "0x1";
  await assert.rejects(stale.signTransaction(await stale.signAuthorization()), /nonce changed/);
  const revoked = await harness();
  await assert.rejects(revoked.signTransaction(await revoked.signAuthorization(), async () => { revoked.state.revoked = true; }), /revoked/);
  assert.equal(stale.state.broadcast.length + revoked.state.broadcast.length, 0);
});


test("source revocation during final asynchronous device validation blocks the synchronous commit", async () => {
  const h = await harness(); let sourceActive = true; let committed = false;
  await assert.rejects(h.signTransaction(await h.signAuthorization(), async () => {
    h.state.onGuard = () => { sourceActive = false; };
    return () => { if (!sourceActive) throw new Error("source revoked"); committed = true; };
  }), /source revoked/);
  assert.equal(committed, false); assert.equal(h.state.broadcast.length, 0);
});
