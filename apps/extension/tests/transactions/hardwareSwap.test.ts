import assert from "node:assert/strict";
import test from "node:test";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import type { KeycardShellAccount, LedgerAccount, TrezorAccount } from "../../src/chrome/types";
import type { SwapTxEntry } from "../../src/chrome/transactions/swaps/types";

const address = `0x${"11".repeat(20)}`;
const hash = `0x${"ab".repeat(32)}`;
const gas = [0, 1, 2].map((n) => ({ gasLimit: String(100000 + n),
  maxFeePerGas: String(200 + n), maxPriorityFeePerGas: String(10 + n) }));
const entries = (bridge: boolean, count = 2): SwapTxEntry[] => Array.from({ length: count }, (_, i) => ({
  tx: { from: address, to: `0x${"22".repeat(20)}`, data: `0x0${i}`, value: "0x0", chainId: 8453 },
  origin: i === count - 1 ? "Swap" : "Approve", favicon: null,
  functionName: i === count - 1 ? "swap" : "approve",
  ...(i === count - 1 ? { swapMeta: { sellSymbol: "A", buySymbol: "B" } as SwapTxEntry["swapMeta"],
    ...(bridge ? { bridge: { destinationChainId: 1 } as SwapTxEntry["bridge"] } : {}) } : {}),
}));

test("hardware swaps reuse each signer and stop unsent legs safely", async (t) => {
  const state: any = { history: [], events: [], prompts: [], sent: [], nonce: 8, epoch: "a", unlocked: true };
  Object.assign(globalThis, { __hardwareSwap: state });
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
  const mocks: Record<string, string> = {
    "../../accountStorage": "export const getAccountById = async () => s.account;",
    "../../clearSignedMetaSnapshot": "export const attachClearSignedMetaToHistory = async () => {};",
    "../../forceInclusion/nonceManager": `export const getNextNonce = async () => {
      if (s.nonceFailure) throw Error('Nonce RPC failed'); return s.nonce++; };
      export const releaseUnusedNonce = (_,chain,nonce) => { s.events.push('release-nonce'); s.nonce = nonce; };`,
    "../../forceInclusion/receiptRpc": `export const fetchReceipt = async (url, txHash) => {
      s.events.push("fetch");
      if (s.fetch) return s.fetch(txHash);
      return { transactionHash: txHash, status: "0x1" };
    };`,
    "../../forceInclusion/receiptPoller": `export const applyReceiptToHistory = async (...args) => {
      s.events.push("settle"); s.receipts.push(args);
      return ["success", "0x1"].includes(args[3].status);
    };
      export const startReceiptPolling = (...args) => s.polls.push(args);`,
    "../../ledger/session": `export const ensureLedgerSigningSession = async () => { s.sessions.push('ledger'); if (!s.unlocked) throw Error('Locked'); };`,
    "../../trezor/session": `export const ensureTrezorSigningSession = async () => { s.sessions.push('trezor'); if (!s.unlocked) throw Error('Locked'); };`,
    "../../authTransition": `export const getAuthCeremonyEpoch = () => s.epoch;
      export const isCurrentAuthCeremonyEpoch = epoch => epoch === s.epoch;`,
    "../../sessionCache": "export const getPasswordType = () => s.unlocked ? s.factor : null; export const isWalletUnlocked = () => s.unlocked;",
    "../../txHistoryStorage": `export const addTxToHistory = async row => {
      if (s.failHistory === 'before') throw Error('Disk failed');
      s.history.push(row); s.events.push('history');
      if (s.duringHistory) s.duringHistory();
    }; export const updateTxInHistory = async (id, patch) => {
      if (s.failHistory === 'after') throw Error('Disk failed');
      Object.assign(s.history.find(row => row.id === id), patch);
    };`,
    "@/lib/chains": "export const getStoredResolvedChainById = async () => ({ rpcUrl: 'https://rpc.example' });",
  };
  mocks[path.join(root, "src/lib/chains")] = mocks["@/lib/chains"];
  const signerCode = (provider: string) => `export const signAndBroadcast${provider}Transaction = async input => {
    const index = s.prompts.length; s.prompts.push(input); s.events.push('prompt');
    if (s.rejectAt === index) throw Error('Device rejected');
    if (s.duringSigning) s.duringSigning(index);
    await input.beforeBroadcast({ transactionHash: '${hash}', serializedTransaction: '0x1234' });
    s.sent.push(input); s.events.push('broadcast');
    return { txHash: '${hash}', broadcastUncertain: s.uncertain,
      ...(s.receipt ? { receipt: { status: s.receipt, transactionHash: '${hash}' } } : {}), signedGasLimit: 100000n };
  };`;
  mocks["../../ledger/signing"] = signerCode("Ledger");
  mocks["../../trezor/signing"] = signerCode("Trezor");
  const server = await createServer({ root, configFile: false,
    server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true },
    resolve: { alias: { "@": path.join(root, "src") } },
    plugins: [{ name: "hardware-swap-boundaries", enforce: "pre",
      resolveId(source, importer) {
        if ((importer?.endsWith("/swaps/hardwareDirect.ts") || importer?.endsWith("/swaps/prerequisite.ts")) && source in mocks) return `\0hardware-swap:${Object.keys(mocks).indexOf(source)}`;
      },
      load(id) { if (id.startsWith("\0hardware-swap:")) return "const s = globalThis.__hardwareSwap;" + mocks[Object.keys(mocks)[Number(id.slice(15))]]; },
    }],
  });
  try {
    const { executeHardwareSwap } = await server.ssrLoadModule("/src/chrome/transactions/swaps/hardwareDirect.ts");
    for (const provider of ["ledger", "trezor", "keycardShell"] as const) {
      const account = { id: provider, type: provider, address, deviceId: provider === "keycardShell" ? "79b00088" : "device", hdIndex: 0, hdPath: "m/44'/60'/0'/0/0" } as LedgerAccount | TrezorAccount | KeycardShellAccount;
      const reset = () => Object.assign(state, { account: { ...account }, history: [], events: [], prompts: [], sent: [],
        polls: [], receipts: [], sessions: [], nonce: 8, epoch: "a", factor: "master", unlocked: true,
        rejectAt: -1, uncertain: false, failHistory: null, nonceFailure: false, receipt: null,
        fetch: null, duringSigning: null, duringHistory: null });
      for (const chainId of [1, 56]) {
        reset();
        const calls = entries(false);
        for (const entry of calls) entry.tx.chainId = chainId;
        await executeHardwareSwap(calls, "swap", account, gas);
        assert.deepEqual(state.sent.map((input: any) => input.swapRoute), ["private", "private"]);
      }
      for (const factor of ["master", "agent"]) for (const bridge of [false, true]) {
        await t.test(`${provider} ${factor}: ${bridge ? "bridge" : "swap"} sends two separate calls`, async () => {
          reset(); state.factor = factor;
          const calls = entries(bridge);
          const result = await executeHardwareSwap(calls, "base", account, gas);
          assert.equal(result.success, true); assert.equal(result.error, undefined);
          assert.equal(state.sent.length, 2); assert.equal(state.sessions[0], provider === "keycardShell" ? "ledger" : provider);
          assert.deepEqual(state.prompts.map((p: any) => p.account.type), [provider, provider]);
          assert.deepEqual(state.events, ["prompt", "history", "broadcast", "fetch", "settle", "prompt", "history", "broadcast"]);
          assert.deepEqual(state.prompts.map((p: any) => p.tx.nonce), [8, 9]);
          assert.deepEqual(state.prompts.map((p: any) => p.gasOverrides), gas.slice(0, 2));
          assert.equal(new Set(state.prompts.map((p: any) => p.opId)).size, 2);
          assert.equal(state.history[0].tx.gas, gas[0].gasLimit);
          assert.equal(state.history[1].accountId, account.id);
          assert.equal(state.history[1].accountType, provider);
          assert.deepEqual(state.history[1].bridge, calls[1].bridge);
          assert.deepEqual(state.history[1].swapMeta, calls[1].swapMeta);
          assert.equal(state.polls.length, 1);
          assert.equal(state.receipts.length, 1);
          if (provider === "trezor") assert.notEqual(state.prompts[0].opId, state.history[0].id);
        });
      }
      for (const bridge of [false, true]) {
        await t.test(`${provider}: pending approval gates ${bridge ? "bridge" : "swap"} and a mined revert stops it`, async () => {
          reset();
          let resolveReceipt!: (receipt: unknown) => void;
          const waiting = new Promise<void>((ready) => {
            state.fetch = () => new Promise((resolve) => { resolveReceipt = resolve; ready(); });
          });
          const execution = executeHardwareSwap(entries(bridge), "base", account, gas);
          await waiting;
          assert.equal(state.history[0].status, "pending");
          assert.equal(state.prompts.length, 1);
          resolveReceipt({ transactionHash: hash, status: "0x0" });
          const result = await execution;
          assert.match(result.error, /reverted/);
          assert.equal(state.sent.length, 1);
          assert.equal(state.prompts.length, 1);
          assert.equal(state.polls.length, 0);
        });
      }
      for (const stage of ["duringSigning", "duringHistory"]) {
        await t.test(`${provider}: expiry ${stage} stops broadcast and all remaining calls`, async (ctx) => {
          reset();
          let now = Date.now();
          ctx.mock.method(Date, "now", () => now);
          const calls = entries(true);
          calls[0].reviewExpiresAt = now + 10_000;
          calls[1].reviewExpiresAt = now + 1_000;
          state[stage] = () => { now += 1_000; };
          const result = await executeHardwareSwap(calls, "base", account, gas);
          assert.match(result.error, /expired/);
          assert.equal(state.prompts.length, 1);
          assert.equal(state.sent.length, 0);
          assert.equal(state.history.length, stage === "duringHistory" ? 1 : 0);
          assert.ok(state.history.every((row: any) => row.status === "failed"));
          assert.ok(state.events.includes("release-nonce"));
          assert.equal(state.nonce, 8);
        });
      }
      await t.test(`${provider}: unconfirmed prerequisites return to Activity without another prompt`, async (ctx) => {
        const now = Date.now();
        let elapsed = 0;
        ctx.mock.method(Date, "now", () => now + elapsed);
        for (const scenario of ["timeout", "rpc", "wrong hash", "missing status"]) {
          reset();
          state.fetch = () => {
            if (scenario === "wrong hash") return { transactionHash: "0x00", status: "0x1" };
            if (scenario === "missing status") return { transactionHash: hash };
            elapsed += 61_000;
            if (scenario === "rpc") throw Error("RPC unavailable");
            return null;
          };
          const result = await executeHardwareSwap(entries(true), "base", account, gas);
          assert.match(result.error, /unconfirmed/);
          assert.equal(state.prompts.length, 1);
          assert.equal(state.polls.length, 1);
          assert.equal(state.polls[0][1], hash);
        }
      });
      await t.test(`${provider}: lock while waiting blocks the next prompt`, async () => {
        reset();
        state.fetch = () => { state.unlocked = false; return { transactionHash: hash, status: "0x1" }; };
        const result = await executeHardwareSwap(entries(false), "base", account, gas);
        assert.match(result.error, /session changed/);
        assert.equal(state.prompts.length, 1);
      });
      for (const count of [1, 3]) await t.test(`${provider}: ${count} calls handles native/no approval and setup paths`, async () => {
        reset(); const result = await executeHardwareSwap(entries(false, count), "base", account, gas);
        assert.equal(result.success, true); assert.equal(state.sent.length, count);
        assert.equal(state.receipts.length, count - 1);
      });
      for (const index of [0, 1]) await t.test(`${provider}: device rejection at leg ${index + 1}`, async () => {
        reset(); state.rejectAt = index;
        const result = await executeHardwareSwap(entries(false), "base", account, gas);
        assert.equal(result.success, index > 0); assert.match(result.error, /Device rejected/);
        assert.equal(state.sent.length, index); assert.equal(state.history.length, index);
      });
      for (const change of ["missing", "type", "address", "deviceId", "hdPath", "locked", "epoch"]) {
        await t.test(`${provider}: ${change} during signing blocks broadcast`, async () => {
          reset(); state.duringSigning = () => {
            if (change === "missing") state.account = null;
            else if (change === "locked") state.unlocked = false;
            else if (change === "epoch") state.epoch = "b";
            else state.account = { ...state.account, [change]: "changed" };
          };
          const result = await executeHardwareSwap(entries(false), "base", account, gas);
          assert.equal(result.success, false); assert.equal(state.sent.length, 0); assert.equal(state.prompts.length, 1);
        });
      }
      await t.test(`${provider}: lock during history commit still blocks broadcast`, async () => {
        reset(); state.duringHistory = () => { state.unlocked = false; };
        const result = await executeHardwareSwap(entries(false), "base", account, gas);
        assert.equal(result.success, false); assert.equal(state.sent.length, 0);
        assert.equal(state.history[0].status, "failed");
      });
      for (const scenario of ["uncertain", "reverted", "storage-after-send"]) {
        await t.test(`${provider}: ${scenario} stops remaining calls without replay`, async () => {
          reset(); state.uncertain = scenario === "uncertain";
          state.receipt = scenario === "reverted" ? "reverted" : null;
          state.failHistory = scenario === "storage-after-send" ? "after" : null;
          const result = await executeHardwareSwap(entries(true), "base", account, gas);
          assert.equal(result.success, true); assert.ok(result.error);
          assert.equal(state.sent.length, 1); assert.equal(state.prompts.length, 1);
          assert.ok(!state.events.includes("release-nonce"));
        });
      }
      await t.test(`${provider}: nonce or history failure never broadcasts`, async () => {
        for (const scenario of ["nonce", "history"]) {
          reset(); state.nonceFailure = scenario === "nonce"; state.failHistory = scenario === "history" ? "before" : null;
          const result = await executeHardwareSwap(entries(false), "base", account, gas);
          assert.equal(result.success, false); assert.equal(state.sent.length, 0);
        }
      });
      await t.test(`${provider}: locked session never asks device`, async () => {
        reset(); state.unlocked = false;
        await assert.rejects(executeHardwareSwap(entries(false), "base", account, gas), /Locked/);
        assert.equal(state.prompts.length, 0);
      });
    }
  } finally { await server.close(); delete (globalThis as any).__hardwareSwap; }
});
