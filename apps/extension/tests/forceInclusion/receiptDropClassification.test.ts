import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createServer, type ViteDevServer } from "vite";

test("receipt reconciliation distinguishes dropped transactions from failures", async (t) => {
  let server: ViteDevServer | null = null;
  const hash = `0x${"ab".repeat(32)}`;
  const from = "0x1111111111111111111111111111111111111111";
  const hooks = {
    currentId: "pending",
    latestNonce: 7n,
    receipts: 0, lookups: 0, mined: false, offline: false,
    latestNonceReads: 0,
    records: new Map<string, any>(),
    updates: [] as Array<[string, Record<string, unknown>]>,
    notifications: [] as unknown[],
    advances: [] as unknown[],
  };
  Object.assign(globalThis, { __walletchanReceiptDrops: hooks });

  const pendingRecord = () => ({
    id: "pending",
    status: "pending",
    txHash: hash,
    tx: { from, nonce: 7, chainId: 1 },
    chainId: 1,
    createdAt: Date.now(),
  });
  const reset = () => {
    hooks.currentId = "pending";
    hooks.latestNonce = 7n;
    hooks.receipts = hooks.lookups = 0;
    hooks.mined = hooks.offline = false;
    hooks.latestNonceReads = 0;
    hooks.records = new Map([["pending", pendingRecord()]]);
    hooks.updates = [];
    hooks.notifications = [];
    hooks.advances = [];
  };

  try {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
    server = await createServer({
      root,
      configFile: false,
      server: { middlewareMode: true, hmr: { port: 24_000 + process.pid % 4_000 } },
      optimizeDeps: { noDiscovery: true },
      resolve: { alias: { "@": path.join(root, "src") } },
      plugins: [{
        name: "receipt-drop-boundaries",
        enforce: "pre",
        resolveId(source, importer) {
          const file = importer?.split("?", 1)[0] ?? "";
          if (file.endsWith("/forceInclusion/receiptPolling.ts")) {
            if (source === "../txHistoryStorage") return "\0drop-history";
            if (source === "../../constants/networks") return "\0drop-networks";
          }
          if (file.endsWith("/forceInclusion/receiptFinalizer.ts")) {

            return ({
              "../walletConnectSigner/receipt": "\0drop-verify",
              "../transactions/rpcConfig": "\0drop-rpc-config",
              "../txHistoryStorage": "\0drop-history",
              "./receiptHistory": "\0drop-receipt-history",
              "./receiptNotification": "\0drop-notification",
              "./receiptRpc": "\0drop-receipt-rpc",
              "./receiptSideEffects": "\0drop-effects",
              "./privacyDropMirrors": "\0drop-privacy",
            } as Record<string, string>)[source] ?? null;
          }
          if (file.endsWith("/forceInclusion/receiptSideEffects.ts")) {
            return ({
              "../transactions/rpcConfig": "\0drop-rpc-config",
              "../txHistoryStorage": "\0drop-history",
              "./receiptAuthorityMirrors": "\0drop-authority",
            } as Record<string, string>)[source] ?? null;
          }
          if (file.endsWith("/forceInclusion/replacementReceiptMirror.ts")) {
            return source === "../txHistoryStorage" ? "\0drop-history" : null;
          }
          return null;
        },
        load(id) {
          if (id === "\0drop-rpc-config") {
            return "export const getRpcUrl = async () => 'https://rpc.example';";
          }
          if (id === "\0drop-networks") return "export const FLASHBLOCKS_CHAIN_IDS = new Set([8453]);";
          if (id === "\0drop-verify") return "export const verifyRemoteReceipt = async () => true;";
          if (id === "\0drop-history") return `
            export const getTxHistory = async () => [...globalThis.__walletchanReceiptDrops.records.values()];
            export const getTxById = async (id) => globalThis.__walletchanReceiptDrops.records.get(id) ?? null;
            export const updateTxInHistory = async (id, update) => {
              const hooks = globalThis.__walletchanReceiptDrops;
              hooks.updates.push([id, update]);
              hooks.records.set(id, { ...hooks.records.get(id), ...update });
            };`;
          if (id === "\0drop-receipt-history") {
            return "export const applyReceiptToHistory = async () => true;";
          }
          if (id === "\0drop-notification") {
            return "export const showReceiptNotification = async (...args) => globalThis.__walletchanReceiptDrops.notifications.push(args);";
          }
          if (id === "\0drop-privacy") {
            return "export const recordPrivacyTransactionDropped = async () => {};";
          }
          if (id === "\0drop-authority") {
            return "export const syncDelegationMirrorFromChain = async () => {}; export const markErc7715PermissionRevokedFromReceipt = async () => {};";
          }
          if (id === "\0drop-receipt-rpc") return `
            export const fetchReceipt = async () => {
              const hooks = globalThis.__walletchanReceiptDrops;
              hooks.receipts++;
              if (hooks.offline) throw Error("offline");
              return hooks.mined ? {status:"0x1"} : null;
            };
            export const fetchTxByHash = async () => { globalThis.__walletchanReceiptDrops.lookups++; return null; };
            export const fetchLatestAccountNonce = async () => {
              const hooks = globalThis.__walletchanReceiptDrops;
              hooks.latestNonceReads += 1;
              return hooks.latestNonce;
            };`;
          if (id === "\0drop-effects") {
            return "export const maybeAdvanceSplitBundle = async (...args) => globalThis.__walletchanReceiptDrops.advances.push(args);";
          }
          return null;
        },
      }],
    });

    const finalizer = await server.ssrLoadModule(
      "/src/chrome/forceInclusion/receiptFinalizer.ts",
    );
    const sideEffects = await server.ssrLoadModule(
      "/src/chrome/forceInclusion/receiptSideEffects.ts",
    );

    const polling = await server.ssrLoadModule("/src/chrome/forceInclusion/receiptPolling.ts");
    await t.test("reopening at 30 minutes makes one final check even on Flashblocks", async () => {
      reset();
      const row = hooks.records.get("pending");
      Object.assign(row, { chainId: 8453, broadcastUncertain: true, createdAt: Date.now() - 30 * 60_000 });
      await polling.resumePendingPollers();
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(hooks.records.get("pending").status, "dropped");
      await polling.resumePendingPollers();
      await polling.checkPendingTxReceipt("pending", hash, 8453);
      assert.equal(hooks.receipts, 1);
      assert.equal(hooks.lookups, 0);
      assert.equal(hooks.notifications.length, 1);
      assert.equal(hooks.advances.length, 1);
    });

    await t.test("derived L2 hashes remain recoverable after the broadcast deadline", async () => {
      reset();
      const row = hooks.records.get("pending");
      row.createdAt -= 30 * 60_000;
      row.forceInclusionMeta = { l1TxHash: `0x${"cd".repeat(32)}` };
      hooks.latestNonce = 8n;
      assert.equal(await polling.checkPendingTxReceipt("pending", hash, 1), null);
      assert.equal(hooks.receipts, 1);
      assert.equal(hooks.updates.length, 0);
    });

    await t.test("a failed final lookup ends tracking without claiming a mempool eviction", async () => {
      reset();
      hooks.offline = true;
      hooks.records.get("pending").createdAt -= 30 * 60_000;
      await polling.checkPendingTxReceipt("pending", hash, 1);
      await polling.checkPendingTxReceipt("pending", hash, 1);
      assert.equal(hooks.receipts, 1);
      assert.equal(hooks.records.get("pending").status, "dropped");
      assert.match(hooks.records.get("pending").error, /explorer before retrying/);
    });

    await t.test("a final receipt wins over timeout, including simultaneous Activity checks", async () => {
      reset();
      hooks.mined = true;
      hooks.records.get("pending").createdAt -= 30 * 60_000;
      const check = () => polling.checkPendingTxReceipt("pending", hash, 1);
      assert.deepEqual(await Promise.all([check(), check()]), ["success", null]);
      assert.equal(hooks.receipts, 1);
      assert.equal(hooks.updates.length, 0);
    });

    await t.test("a worker resuming at 10 minutes only polls for five more minutes", async t => {
      reset();
      hooks.records.get("pending").broadcastUncertain = true;
      const row = hooks.records.get("pending");
      t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: row.createdAt + 10 * 60_000 });
      await polling.resumePendingPollers();
      await new Promise(resolve => setImmediate(resolve));
      t.mock.timers.tick(5 * 60_000 - 1);
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(hooks.records.get("pending").status, "pending");
      t.mock.timers.tick(1);
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(hooks.records.get("pending").status, "dropped");
      assert.equal(hooks.receipts, 2);
      assert.equal(hooks.lookups, 1);
    });

    await t.test("a consumed account nonce drops a missing hash immediately", async () => {
      reset();
      hooks.latestNonce = 8n;
      assert.equal(
        await finalizer.checkAndFinalizeReceipt("pending", hash, 1),
        false,
      );
      assert.equal(hooks.records.get("pending").status, "dropped");
      assert.equal(hooks.notifications.length, 1);
      assert.equal(hooks.advances.length, 1);
    });

    await t.test("fast receipt-only checks skip nonce and drop classification", async () => {
      reset();
      hooks.latestNonce = 8n;
      assert.equal(await finalizer.checkAndFinalizeReceipt("pending", hash, 1, undefined, "receiptOnly"), null);
      assert.equal(hooks.latestNonceReads, 0);
      assert.equal(hooks.updates.length, 0);
      assert.equal(await finalizer.checkAndFinalizeReceipt("pending", hash, 1), false);
    });

    await t.test("one missing observation is not enough while the nonce is live", async () => {
      reset();
      assert.equal(
        await finalizer.checkAndFinalizeReceipt("pending", hash, 1),
        null,
      );
      assert.equal(hooks.records.get("pending").status, "pending");
      assert.equal(hooks.updates.length, 0);
    });

    await t.test("ambiguous broadcasts bypass both fast and timed drop checks", async () => {
      reset();
      hooks.records.get("pending").broadcastUncertain = true;
      hooks.latestNonce = 8n;
      assert.equal(
        await finalizer.checkAndFinalizeReceipt("pending", hash, 1),
        null,
      );
      assert.equal(hooks.latestNonceReads, 0);
      assert.equal(hooks.records.get("pending").status, "pending");
    });

    await t.test("a mined replacement drops its exact pending replacement chain", async () => {
      reset();
      const originalHash = `0x${"cd".repeat(32)}`;
      const firstHash = `0x${"ef".repeat(32)}`;
      hooks.records.set("original", {
        ...pendingRecord(),
        id: "original",
        txHash: originalHash,
      });
      hooks.records.set("first-replacement", {
        ...pendingRecord(),
        id: "first-replacement",
        txHash: firstHash,
        replacement: {
          kind: "speedUp",
          originalTxId: "original",
          originalTxHash: originalHash,
          nonce: 7,
          minimumMaxFeePerGas: "100",
          minimumMaxPriorityFeePerGas: "10",
        },
      });
      hooks.records.set("replacement", {
        ...pendingRecord(),
        id: "replacement",
        replacement: {
          kind: "speedUp",
          originalTxId: "first-replacement",
          originalTxHash: firstHash,
          nonce: 7,
          minimumMaxFeePerGas: "130",
          minimumMaxPriorityFeePerGas: "12",
        },
      });
      await sideEffects.applyReceiptStateMirrors({
        txId: "replacement",
        txHash: hash,
        chainId: 1,
        receipt: { status: "0x1" },
        succeeded: true,
      });
      assert.equal(hooks.records.get("original").status, "dropped");
      assert.equal(hooks.records.get("first-replacement").status, "dropped");
      assert.match(hooks.records.get("original").error, /replaced/i);
    });
  } finally {
    await server?.close();
    Reflect.deleteProperty(globalThis, "__walletchanReceiptDrops");
  }
});
