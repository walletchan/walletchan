import assert from "node:assert/strict";
import test from "node:test";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mainnet } from "viem/chains";
import { createWalletClient, custom, parseTransaction, keccak256, parseSignature, toHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { createServer } from "vite";

// Device boundary only is faked: real serialization, recovered-signer checks,
// raw adapter, final lock boundary and ambiguity handling are exercised.
for (const provider of ["ledger", "gridplus", "trezor"] as const) test(provider + " force-inclusion raw signing preserves device and session authority", async (t) => {
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(String(url), "https://rpc.invalid/");
    const { method, id } = JSON.parse(String(init.body));
    assert.equal(method, "eth_getTransactionCount");
    return Response.json({ id, jsonrpc: "2.0", result: "0x0" });
  });
  const key = privateKeyToAccount(`0x${"11".repeat(32)}`);
  const other = privateKeyToAccount(`0x${"22".repeat(32)}`);
  const account = { id: provider, type: provider, address: key.address, deviceId: key.address, createdAt: 1, hdIndex: 0, ...(provider === "gridplus" ? { walletUid: "wallet" } : {}), hdPath: "m/44'/60'/0'/0/0" };
  const state = {
    current: { ...account }, epoch: "epoch", passwordType: "master" as string | null,
    generation: 1, cancelled: [] as string[],
    prompt: async (opId: string) => {
      assert.equal(state.locked, false);
      state.deviceCalls.push({ opId }); await state.duringDevice();
      if (state.reject) throw Error("Device rejected");
    },
    gridSign: async (payload: `0x${string}`) => parseSignature(await (state.wrongSigner ? other : key).sign({ hash: keccak256(payload) })),
    trezorSign: async (tx: any) => {
      const serializedTx = await (state.wrongSigner ? other : key).signTransaction({
        chainId: tx.chainId, type: "eip1559", nonce: Number(tx.nonce), value: BigInt(tx.value), gas: BigInt(tx.gasLimit),
        to: tx.to, data: tx.data, maxFeePerGas: BigInt(tx.maxFeePerGas), maxPriorityFeePerGas: BigInt(tx.maxPriorityFeePerGas),
      });
      const { r, s, yParity } = parseTransaction(serializedTx);
      return { r, s, v: toHex(yParity!), serializedTx };
    },
    locked: false, deviceCalls: [] as any[], sends: [] as any[], keyReads: 0,
    duringDevice: async () => {}, reject: false, wrongSigner: false,
    sign: async (unsignedTx: `0x${string}`) => {
      const transaction = parseTransaction(unsignedTx);
      const signed = parseTransaction(await (state.wrongSigner ? other : key).signTransaction(transaction as never));
      return { r: signed.r, s: signed.s, v: Number(signed.yParity) };
    },
  };
  Object.assign(globalThis, { __fiSigner: state });
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
  const server = await createServer({ root, configFile: false, server: { middlewareMode: true, hmr: false },
    optimizeDeps: { noDiscovery: true }, resolve: { alias: { "@": path.join(root, "src") } },
    plugins: [{ name: "fi-signer-boundaries", enforce: "pre",
      resolveId(source, importer) {
        const file = importer?.split("?", 1)[0] ?? "";
        if (file.endsWith("/ledger/signing.ts") && source === "./offscreenBridge") return "\0fi-device";
        if (file.endsWith("/trezor/signing.ts") && source === "./offscreenBridge") return "\0fi-trezor";
        if (file.endsWith("/gridplus/signing.ts")) return ({
          "./client": "\0fi-grid", "./deviceReview": "\0fi-review",
          "../../lib/chains": "\0fi-chains",
        } as Record<string, string>)[source];
        if (file.endsWith("/forceInclusion/rawSigner.ts")) return ({
          "../accountStorage": "\0fi-account", "../accounts/localKeyResolver": "\0fi-key",
          "../authTransition": "\0fi-epoch", "../sessionCache": "\0fi-session",
          "../trezor/session": "\0fi-unlock", "../trezor/offscreenBridge": "\0fi-trezor",
          "../gridplus/client": "\0fi-grid", "../ledger/offscreenBridge": "\0fi-device",
          "../ledger/session": "\0fi-unlock", "../storageLock": "\0fi-lock",
        } as Record<string, string>)[source];
      },
      load(id) {
        const s = "const s = globalThis.__fiSigner;";
        if (id === "\0fi-chains") return "export const getStoredResolvedChainById = async () => ({rpcUrl:'https://rpc.invalid/'});";
        if (id === "\0fi-review") return "export const reviewDeviceCall = async () => ({ allowRawCalldata: true, recheck: async () => {} });";
        if (id === "\0fi-grid") return s + `
          export const ensureGridPlusSigningSession = async () => { if (!s.passwordType) throw Error('Locked'); };
          export const captureGridPlusPairingGuard = async () => {
            const generation = s.generation;
            return async () => { if (generation !== s.generation) throw Error('Pairing changed'); };
          };
          export const cancelGridPlusOperation = async id => s.cancelled.push(id);
          export const withGridPlusClient = async ({opId}, work) => work({
            getFwVersion: () => ({major: 1}),
            sign: async ({data}) => { await s.prompt(opId); return {sig: await s.gridSign(data.payload)}; }
          }, async () => {});`;
        if (id === "\0fi-trezor") return s + `
          export const cancelTrezorOperation = async id => s.cancelled.push(id);
          export const signTrezorTransaction = async input => { await s.prompt(input.opId); return s.trezorSign(input.transaction); };`;
        if (id === "\0fi-account") return s + "export const getAccountById = async () => s.current;";
        if (id === "\0fi-key") return s + "export const getLocalPrivateKeyForAccount = async () => { s.keyReads++; throw Error('No hardware key'); };";
        if (id === "\0fi-epoch") return s + "export const getAuthCeremonyEpoch = () => s.epoch; export const isCurrentAuthCeremonyEpoch = e => e === s.epoch;";
        if (id === "\0fi-session") return s + "export const getPasswordType = () => s.passwordType;";
        if (id === "\0fi-unlock") return s + "export const ensureLedgerSigningSession = async () => { if (!s.passwordType) throw Error('Locked'); }; export const ensureTrezorSigningSession = ensureLedgerSigningSession;";
        if (id === "\0fi-lock") return s + "export const WALLET_SECRET_OPERATION_LOCK_KEY = 'wallet'; export const withStorageLock = async (k, f) => { s.locked = true; try { return await f(); } finally { s.locked = false; } };";
        if (id === "\0fi-device") return s + `
          export const cancelLedgerOperation = async id => s.cancelled.push(id);
          export const signLedgerTransaction = async input => {
            if (s.locked) throw Error('Wallet lock held during device prompt');
            s.deviceCalls.push(input); await s.duringDevice();
            if (s.reject) throw Error('Device rejected');
            return s.sign(input.unsignedTx);
          };
          export const signLedgerMessage = async () => { throw Error('unexpected'); };
          export const signLedgerTypedData = signLedgerMessage;`;
      },
    }],
  });
  try {
    const { createRawForceInclusionSigner } = await server.ssrLoadModule("/src/chrome/forceInclusion/rawSigner.ts");

    if (provider === "ledger") {
      const { signPreparedLedgerTransaction } = await server.ssrLoadModule("/src/chrome/ledger/signing.ts");
      await assert.rejects(signPreparedLedgerTransaction({
        account, opId: "request", transaction: { chainId: 1, type: "eip7702" },
      }), /Unsupported/);
    }
    const transaction = { chainId: 4663, type: "eip1559", nonce: 7, to: key.address, value: 1n, gas: 21000n, maxFeePerGas: 10n, maxPriorityFeePerGas: 1n };
    const reset = () => {
      state.current = { ...account }; state.epoch = "epoch"; state.passwordType = "master";
      state.deviceCalls = []; state.sends = []; state.reject = false; state.wrongSigner = false; state.duringDevice = async () => {};
    };
    for (const passwordType of ["master", "agent"]) await t.test(`${passwordType} signs a child without sending, then broadcasts exact parent bytes`, async () => {
      reset(); state.passwordType = passwordType;
      const signer = await createRawForceInclusionSigner({ account, opId: "request" });
      const child = await signer.signChild(transaction);
      assert.equal(parseTransaction(child).chainId, 4663);
      assert.equal(state.sends.length, 0);
      let checked = false;
      const parent = { ...transaction, chainId: 1, nonce: 9, data: child, value: 0n };
      const client = createWalletClient({
        account: signer.account,
        chain: mainnet,
        transport: custom({ request: async ({ method, params }: any) => {
          if (method === "eth_chainId") return "0x1";
          assert.equal(method, "eth_sendRawTransaction");
          assert.equal(state.locked, true);
          assert.equal(checked, true);
          state.sends.push(params[0]);
          return keccak256(params[0]);
        } }, { retryCount: 0 }),
      });
      const result = await signer.broadcast(client, parent, { chainId: 1, supportsSyncSend: false, beforeBroadcast: async () => { checked = true; } });
      assert.equal(parseTransaction(state.sends[0]).chainId, 1);
      assert.equal(parseTransaction(state.sends[0]).data, child);
      assert.equal(result.txHash, keccak256(state.sends[0]));
      assert.equal(state.deviceCalls.length, 2);
      if (provider !== "ledger") assert.notEqual(state.deviceCalls[0].opId, state.deviceCalls[1].opId);
      assert.equal(state.keyReads, 0);
    });
    for (const [name, mutate] of [
      ["lock", () => { state.passwordType = null; }],
      ["new session", () => { state.epoch = "changed"; }],
      ["removed account", () => { state.current = null as any; }],
      ["changed device", () => { state.current.deviceId = "other"; }],
      ["changed derivation", () => { state.current.hdPath = "m/44'/60'/1'/0/0"; }],
    ] as const) await t.test(`${name} during a device prompt blocks signed-byte release`, async () => {
      reset(); const signer = await createRawForceInclusionSigner({ account, opId: "request" });
      state.duringDevice = async () => mutate();
      await assert.rejects(signer.signChild(transaction), /authorization changed|no longer available/);
      assert.equal(state.sends.length, 0);
    });
    await t.test("cancellation, wrong recovered signer and device rejection fail closed", async () => {
      reset(); const controller = new AbortController();
      const signer = await createRawForceInclusionSigner({ account, opId: "request", signal: controller.signal });
      state.duringDevice = async () => controller.abort();
      await assert.rejects(signer.signChild(transaction), /authorization changed/);
      assert.deepEqual(state.cancelled, [state.deviceCalls[0].opId]);
      reset(); const fresh = await createRawForceInclusionSigner({ account, opId: "request" });
      state.wrongSigner = true; await assert.rejects(fresh.signChild(transaction), /different account|different wallet|unexpected account|does not match|unexpected address/i);
      state.wrongSigner = false; state.reject = true; await assert.rejects(fresh.signChild(transaction), /Device rejected/);
    });
    if (provider === "gridplus") await t.test("wallet swap and re-pairing invalidate the child approval", async () => {
      for (const change of [() => { state.current.walletUid = "other"; }, () => { state.generation++; }]) {
        reset();
        const signer = await createRawForceInclusionSigner({ account, opId: "request" });
        await signer.signChild(transaction);
        change();
        await assert.rejects(signer.account.signTransaction({ ...transaction, chainId: 1 }), /no longer available|Pairing changed/);
        assert.equal(state.deviceCalls.length, 1);
      }
    });
    if (provider === "gridplus") await t.test("a wrapped self-call still respects the 7702 opt-out", async () => {
      reset();
      const signer = await createRawForceInclusionSigner({ account, opId: "request", requires7702: true });
      Object.assign(state.current, { eip7702Disabled: true });
      await assert.rejects(signer.signChild(transaction), /disabled/);
      assert.equal(state.deviceCalls.length, 0);
    });
    await t.test("hardware force inclusion cannot sign delegation lists", async () => {
      reset();
      const signer = await createRawForceInclusionSigner({ account, opId: "request" });
      await assert.rejects(signer.signChild({ ...transaction, type: "eip7702" }), /delegation/);
      assert.equal(state.deviceCalls.length, 0);
    });
    await t.test("parent rejection never broadcasts and a fresh attempt can sign", async () => {
      reset();
      const signer = await createRawForceInclusionSigner({ account, opId: "request" });
      const parent = { ...transaction, chainId: 1, data: await signer.signChild(transaction) };
      const client = { prepareTransactionRequest: async () => parent, signTransaction: signer.account.signTransaction,
        request: async () => { throw Error("Unexpected broadcast"); } };
      state.reject = true;
      await assert.rejects(signer.broadcast(client, parent, { chainId: 1 }), /Device rejected/);
      state.reject = false;
      const retry = await createRawForceInclusionSigner({ account, opId: "request" });
      await retry.signChild(transaction);
      if (provider !== "ledger") assert.equal(new Set(state.deviceCalls.map(c => c.opId)).size, 3);
    });
    await t.test("locked wallets and missing chain IDs never prompt", async () => {
      reset(); state.passwordType = null;
      await assert.rejects(createRawForceInclusionSigner({ account, opId: "request" }), /Locked/);
      reset();
      const signer = await createRawForceInclusionSigner({ account, opId: "request" });
      await assert.rejects(signer.signChild({ ...transaction, chainId: undefined }), /chain ID|chain-bound/);
      assert.equal(state.deviceCalls.length, 0);
    });
  } finally { await server.close(); delete (globalThis as any).__fiSigner; }
});
