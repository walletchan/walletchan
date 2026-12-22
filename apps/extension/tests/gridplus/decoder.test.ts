import assert from "node:assert/strict";
import test from "node:test";
import { Buffer } from "buffer";
import * as viem from "viem";
import { privateKeyToAccount } from "viem/accounts";
import * as viemUtils from "viem/utils";
import * as viemActions from "viem/actions";
import { Calldata } from "gridplus-sdk";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as executionPolicy from "../../src/chrome/gridplus/executionPolicy";
import * as authorization from "../../src/chrome/gridplus/authorization";
import { reviewDeviceCall } from "../../src/chrome/gridplus/deviceReview";
import * as relay from "../../src/lib/gridPlusRelay";
import * as policy from "../../src/chrome/gridplus/decoder";

const abi = viem.parseAbi(["function transfer(address recipient, uint256 amount)"]);
const to = "0x1111111111111111111111111111111111111111";
const data = viem.encodeFunctionData({ abi, functionName: "transfer", args: [to, 123n] });

test("decoder rejects ambiguous, noncanonical and misleading display inputs", () => {
  assert.equal(policy.selectGridPlusDecoderAbi(abi, data).name, "transfer");
  for (const [entries, bytes] of [[[], data], [[...abi, ...abi], data], [abi, `${data}00`],
    [[{ ...abi[0], inputs: [{ name: "hidden\nrecipient", type: "address" }, abi[0].inputs[1]] }], data]] as const) {
    assert.throws(() => policy.selectGridPlusDecoderAbi(entries as viem.Abi, bytes as viem.Hex));
  }
  assert.throws(() => policy.selectGridPlusDecoderAbi(abi, `0xa9059cbb${"ff".repeat(12)}${to.slice(2)}${"0".repeat(64)}`));
});

test("firmware budget includes decoder header and prevents digest fallback", () => {
  policy.assertGridPlusDecoderFits(3019);
  policy.assertGridPlusDecoderFits(1987, 1024);
  for (const sizes of [[3020, 0], [1988, 1024], [1, 1025], [0, 0], [NaN, 0]]) {
    assert.throws(() => policy.assertGridPlusDecoderFits(...sizes as [number, number]));
  }
});

async function harness() {
  const state = { firmware: { major: 0, minor: 15, fix: 0 }, calls: [] as any[] };
  class Client {
    getFwVersion() { return state.firmware; }
    async sign(request: unknown) { state.calls.push(request); return { sig: {} }; }
    getStateData() { return "{}"; }
    getActiveWallet() { return { uid: Buffer.alloc(32) }; }
  }
  const mocks: Record<string, unknown> = {
    "./executionPolicy": executionPolicy,
    buffer: { Buffer }, viem, "../chrome/gridplus/authorization": authorization, "gridplus-sdk": { Client, Calldata },
    "../chrome/gridplus/decoder": policy,
    "../lib/gridPlusRelay": relay,
    "../constants/externalUrls": { GRIDPLUS_RELAY_URL: "test" },
    "../chrome/gridplus/types": { GRIDPLUS_APP_NAME: "WalletChan" },
    "../app/buildFeatures": { GRIDPLUS_BUILD_ENABLED: true },
  };
  const source = await readFile(new URL("../../src/offscreen/gridplusClient.ts", import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} as any };
  runInNewContext(`(function(require,module,exports) { ${code}\n})`)((name: string) => {
    assert.ok(mocks[name], `unexpected dependency ${name}`); return mocks[name];
  }, module, module.exports);
  const run = (payload: viem.Hex, decoderAbi?: unknown, allowRawCalldata?: boolean, encodingType = 4, nested?: unknown, method = "sign") => module.exports.handleGridPlusOffscreenMessage({
    type: "offscreen:gridplus", method, privateKey: "01".repeat(32), timeout: 120000,
    params: { data: { payload, decoderAbi, nested, allowRawCalldata, encodingType, curveType: 0, hashType: 1, signerPath: [1] } },
  });
  return { state, run, dispatch: module.exports.handleGridPlusOffscreenMessage };
}

test("offscreen rejects a restored SDK session bound to another relay", async () => {
  const h = await harness();
  const stateData = JSON.stringify({ name: "WalletChan", deviceId: "SD0001", privKey: "01".repeat(32), baseUrl: "https://other.example" });
  await assert.rejects(h.dispatch({ type: "offscreen:gridplus", method: "sign", timeout: 1000,
    relayUrl: "http://localhost:8080", stateData }), /Invalid GridPlus bridge state/);
  assert.equal(h.state.calls.length, 0);
});
const payload = (callData: viem.Hex = data) => viem.serializeTransaction({
  type: "eip1559", chainId: 1, to, data: callData, nonce: 0, gas: 100000n, maxFeePerGas: 2n, maxPriorityFeePerGas: 1n,
});

test("decoder preflight compiles without prompting or accepting a raw fallback", async () => {
  const h = await harness();
  await h.run(payload(), abi[0], false, 4, undefined, "checkDecoder");
  await assert.rejects(h.run(payload(), undefined, true, 4, undefined, "checkDecoder"));
  assert.equal(h.state.calls.length, 0);
});

test("offscreen attaches expected GridPlus RLP decoder without changing transaction bytes", async () => {
  const h = await harness();
  await h.run(payload(), abi[0]);
  const request = h.state.calls[0];
  assert.equal(request.data.payload, payload());
  assert.equal(request.data.decoderAbi, undefined);
  assert.deepEqual(viem.fromRlp(viem.toHex(request.data.decoder)), [viem.toHex("transfer"),
    [viem.toHex("recipient"), "0x01", "0x", []], [viem.toHex("amount"), "0x03", "0x20", []]]);
});

test("offscreen refuses missing/substituted decoders, old firmware and oversized calls before prompting", async () => {
  const h = await harness();
  await assert.rejects(h.run(payload()));
  await assert.rejects(h.run(payload(), viem.parseAbi(["function approve(address spender, uint256 amount)"])[0]));
  h.state.firmware.minor = 14;
  await assert.rejects(h.run(payload(), abi[0]), /firmware/);
  h.state.firmware.minor = 15;
  await assert.rejects(h.run(payload(`0x${"00".repeat(3020)}`), abi[0]));
  assert.equal(h.state.calls.length, 0);
  await h.run(payload("0x"));
  assert.equal(h.state.calls.length, 1);
  assert.equal(h.state.calls[0].data.decoder, undefined);
});

test("ABI lookup preserves authority and allows raw calldata only when metadata is unavailable", async () => {
  for (const scenario of ["revoked", "decoded", "unavailable"]) {
  let finishLookup!: (result: unknown) => void;
  const lookup = new Promise(resolve => { finishLookup = resolve; });
  let startedLookup!: () => void;
  const started = new Promise<void>((resolve) => { startedLookup = resolve; });
  let revoked = false;
  let prompts = 0;
  const mocks: Record<string, unknown> = {
    "./executionPolicy": executionPolicy,
    viem: { ...viem, createWalletClient: () => ({ prepareTransactionRequest: async () => ({
      type: "eip1559", chainId: 1, to, data, nonce: 0, gas: 100000n, maxFeePerGas: 2n, maxPriorityFeePerGas: 1n,
    }) }) },
    "../../constants/chainRegistry": { RPC_URLS: { 1: "unused" }, VIEM_CHAINS: { 1: {} } },
    "../../lib/chains": { getStoredResolvedChainById: async () => null },
    "../localSigner": { broadcastSerializedTransaction: () => assert.fail("unexpected broadcast") },
    "./client": { withGridPlusClient: async (_input: unknown, work: (...args: any[]) => unknown) => work({ request: async (method: string) => { assert.equal(method, "checkDecoder"); assert.equal(scenario, "decoded"); return true; }, getFwVersion: () => ({ major: 0, minor: 18 }), sign: (request: any) => { prompts++;
      assert.equal(request.data.allowRawCalldata, scenario === "unavailable");
      assert.equal(!!request.data.decoderAbi, scenario === "decoded");
      throw new Error("device-review");
    } }, async () => {
      if (revoked) throw new Error("revoked");
    }) },
    "./authorization": authorization, "viem/utils": viemUtils, "viem/actions": viemActions,
    "./sdk": { gridPlusSdk: { signing: { CURVES: {}, HASHES: {}, ENCODINGS: {} } } },
    "./derivation": { gridPlusPathIndices: () => [1] }, "./verification": {}, "./decoder": policy,
    "./deviceReview": { reviewDeviceCall: (...args: Parameters<typeof reviewDeviceCall>) =>
      reviewDeviceCall(args[0], args[1], args[2], async () => {
        startedLookup();
        await lookup;
        return scenario === "unavailable" ? undefined : { abi: abi[0] };
      }, args[4]) },
  };
  const source = await readFile(new URL("../../src/chrome/gridplus/signing.ts", import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} as any };
  runInNewContext(`(function(require,module,exports) { ${code}\n})`)((name: string) => {
    assert.ok(mocks[name], `unexpected dependency ${name}`); return mocks[name];
  }, module, module.exports);
  const pending = module.exports.signAndBroadcastGridPlusTransaction({ account: { address: to }, tx: { from: to, chainId: 1, to, data, nonce: 0 } });
  await started;
  revoked = scenario === "revoked";
  finishLookup(scenario === "unavailable" ? {} : { abi });
  await assert.rejects(pending, scenario === "revoked" ? /revoked/ : /device-review/);
  assert.equal(prompts, scenario === "revoked" ? 0 : 1);
  }
});


test("explicit raw-calldata requests retain full transaction bytes and still block digest fallback", async () => {
  const h = await harness();
  await h.run(payload(), undefined, true);
  assert.equal(h.state.calls.length, 1);
  assert.equal(h.state.calls[0].data.payload, payload());
  assert.equal(h.state.calls[0].data.decoder, undefined);
  assert.equal(h.state.calls[0].data.allowRawCalldata, undefined);
  await assert.rejects(h.run(payload(`0x${"00".repeat(3020)}`), undefined, true), /too large/);
  assert.equal(h.state.calls.length, 1);
  await assert.rejects(h.run(payload(), viem.parseAbi(["function approve(address spender, uint256 amount)"])[0], true));
  assert.equal(h.state.calls.length, 1);
});


test("offscreen validates dedicated 7702 encodings and keeps decoder bytes attached to type-4", async () => {
  const h = await harness(); h.state.firmware = { major: 0, minor: 18, fix: 9 };
  const authPayload = authorization.gridPlusAuthorizationPayload({ contractAddress: to, chainId: 1, nonce: 1 });
  await h.run(authPayload, undefined, undefined, 6);
  const signer = privateKeyToAccount(`0x${"01".repeat(32)}`);
  const auth = await signer.signAuthorization({ address: to, chainId: 1, nonce: 1 });
  const tx = viem.serializeTransaction({ type: "eip7702", chainId: 1, to, data, nonce: 0, gas: 200000n,
    maxFeePerGas: 2n, maxPriorityFeePerGas: 1n, authorizationList: [auth] });
  await h.run(tx, abi[0], undefined, 7);
  assert.equal(h.state.calls[1].data.payload, tx);
  assert.ok(h.state.calls[1].data.decoder.length);
  await assert.rejects(h.run(tx, abi[0], undefined, 4), /encoding/);
  await assert.rejects(h.run(payload(), abi[0], undefined, 7), /envelope/);
  const chainZero = `0x05${viem.toRlp(["0x", to, "0x01"]).slice(2)}` as viem.Hex;
  await assert.rejects(h.run(chainZero, undefined, undefined, 6));
  h.state.firmware.fix = 8;
  await assert.rejects(h.run(authPayload, undefined, undefined, 6), /firmware/);
  assert.equal(h.state.calls.length, 2);
});

test("nested multicall decoders bind every target, index and byte to the signed payload", async () => {
  const h = await harness();
  const multi = viem.parseAbi(["function multicall(bytes[] calls)"])[0];
  const calls = [data, viem.encodeFunctionData({ abi, functionName: "transfer", args: [to, 456n] })];
  const outer = viem.encodeFunctionData({ abi: [multi], functionName: "multicall", args: [calls] });
  const nested = { index: 0, target: to, calls: calls.map(data => ({ data, abi: abi[0] })) };
  const run = (value: unknown) => h.run(payload(outer), multi, false, 4, value);
  await assert.rejects(run(nested), /firmware/);
  h.state.firmware.minor = 16;
  await assert.rejects(run({ ...nested, target: viem.zeroAddress }), /target/);
  await assert.rejects(run({ ...nested, index: 1 }), /target/);
  await assert.rejects(run({ ...nested, calls: nested.calls.slice().reverse() }), /calldata/);
  await assert.rejects(run({ ...nested, calls: nested.calls.slice(1) }), /target/);
  await run(nested);
  assert.equal(h.state.calls.length, 1);
  const result = h.state.calls[0].data;
  assert.equal(result.payload, payload(outer));
  assert.equal(result.nested, undefined);
  const def = viem.fromRlp(viem.toHex(result.decoder)) as any[];
  assert.equal(def[1][4].length, 2);
  assert.equal(def[1][4][0][0], viem.toHex("transfer"));
});

test("Safe CALL can bind a nested decoder, delegatecall remains opaque", async () => {
  const entry = viem.parseAbi(["function execTransaction(address to,uint256 value,bytes data,uint8 operation,uint256 safeTxGas,uint256 baseGas,uint256 gasPrice,address gasToken,address refundReceiver,bytes signatures)"])[0];
  const outer = (op: number) => viem.encodeFunctionData({ abi: [entry], functionName: "execTransaction",
    args: [viem.zeroAddress, 0n, data, op, 0n, 0n, 0n, to, to, "0x12"] });
  assert.equal(policy.nestedCandidates(entry, to, outer(1)), undefined);
  const nested = { index: 2, target: viem.zeroAddress, calls: [{ data, abi: abi[0] }] };
  const h = await harness();
  h.state.firmware.minor = 18;
  await h.run(payload(outer(0)), entry, false, 4, nested);
  const decoded = viem.fromRlp(viem.toHex(h.state.calls[0].data.decoder)) as any[];
  assert.equal(decoded[3][4][0][0], viem.toHex("transfer"));
});

test("recursive RLP preserves each call and refuses altered grandchildren and excessive depth", async () => {
  const h = await harness();
  h.state.firmware.minor = 18;
  const multi = viem.parseAbi(["function multicall(bytes[] calls)"])[0];
  const wrap = (child: policy.GridPlusNestedDecoder["calls"][number]) => ({
    abi: multi,
    data: viem.encodeFunctionData({ abi: [multi], functionName: "multicall", args: [[child.data]] }),
    nested: { index: 0, target: to, calls: [child] },
  });
  const tree = wrap(wrap(wrap({ data, abi: abi[0] })));
  await h.run(payload(tree.data), multi, false, 4, tree.nested);
  let def = viem.fromRlp(viem.toHex(h.state.calls[0].data.decoder)) as any[];
  for (let level = 0; level < 3; level++) {
    assert.equal(def[0], viem.toHex("multicall"));
    assert.equal(def[1][4].length, 1);
    def = def[1][4][0];
  }
  assert.equal(def[0], viem.toHex("transfer"));
  const deep = wrap(tree);
  await assert.rejects(h.run(payload(deep.data), multi, false, 4, deep.nested), /limits/);
  tree.nested.calls[0].nested!.calls[0].data = "0xdeadbeef";
  await assert.rejects(h.run(payload(tree.data), multi, false, 4, tree.nested), /calldata/);
  assert.equal(h.state.calls.length, 1);
});
