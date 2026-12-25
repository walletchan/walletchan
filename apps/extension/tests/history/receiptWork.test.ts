import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

test("details share the finalizer's sealed receipt and transaction lookup without hiding failed enrichment", { timeout: 10000 }, async t => {
  const hash = "0x" + "ab".repeat(32);
  const receipt = { blockNumber: "0x5", blockHash: "sealed", gasUsed: "0x5208", effectiveGasPrice: "0x1", status: "0x1" };
  const tx: any = { id: "submitted", txHash: hash, chainId: 8453, tx: { from: "0x" + "12".repeat(20) } };
  const calls: string[] = [];
  let finish!: () => void;
  const gate = new Promise<void>(resolve => { finish = resolve; });
  let started!: () => void;
  const extracting = new Promise<void>(resolve => { started = resolve; });
  const state = { started, tx, receipt, hash, calls, gate, repairs: 0, extractions: 0 };
  Object.assign(globalThis, { __receiptWorkTest: state });
  t.after(() => Reflect.deleteProperty(globalThis, "__receiptWorkTest"));
  const mocks: Record<string, string> = {
    rpcClient: `export async function fetchRpcResult(url, method, params) {
      s.calls.push(method);
      if (url === 'missing') return null;
      if (url === 'wrong-hash') return { hash: '0xdead', gas: '0xffff' };
      if (method === 'eth_getTransactionByHash') return { hash: params[0], gas: '0x6000' };
      if (method === 'eth_blockNumber') return '0x6';
      if (method === 'eth_getBlockByNumber') return { hash: 'sealed' };
      if (method === 'eth_getTransactionReceipt') return s.receipt;
      throw Error(method);
    }`,
    receiptTransport: "export const fetchRawTransactionReceipt = async () => null, fetchBundleReceipt = () => {}, toBundleReceipt = () => {};",
    rpcConfig: "export const getRpcUrl = async () => 'rpc';",
    repository: "export const getTxById = async () => s.tx;",
    txHistoryStorage: `export const getTxById = async () => s.tx;
      export const updateTxInHistory = async (_, changes) => Object.assign(s.tx, changes);`,
    receiptNotification: "export const showReceiptNotification = async () => {};",
    receiptSideEffects: "export const applyPostNotificationReceiptEffects = async () => {}, applyReceiptStateMirrors = async () => {};",
    userOperationEvent: "export const getUserOperationTokenFeeFromReceipt = () => null;",
    receiptReconciliationWorker: "export const reconcileReceiptDerivedHistory = async () => { s.repairs++; };",
    assetChangePersistence: `export async function extractAndStoreAssetChanges({ receipt }) {
      s.extractions++; s.started();
      await s.gate;
      s.tx.assetChanges = { version: 2, blockNumber: receipt.blockNumber };
    }`,
  };
  const server = await createServer({
    root: fileURLToPath(new URL("../..", import.meta.url)), configFile: false,
    server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true },
    plugins: [{ name: "history-boundaries", enforce: "pre",
      resolveId(source) {
        const name = source.split("/").at(-1)!;
        if (Object.hasOwn(mocks, name)) return "\0mock:" + name;
      },
      load(id) {
        if (id.startsWith("\0mock:")) return "const s = globalThis.__receiptWorkTest;" + mocks[id.slice(6)];
      },
    }],
  });
  t.after(() => server.close());
  const { applyReceiptToHistory } = await server.ssrLoadModule("/src/chrome/forceInclusion/receiptHistory.ts");
  const { queueAssetChangesBackfill } = await server.ssrLoadModule("/src/chrome/history/receiptEnrichment.ts");
  const { trackSettledExtraction } = await server.ssrLoadModule("/src/chrome/history/receiptWork.ts");
  const { lookupHistoryTransaction, lookupHistoryGasLimit } = await server.ssrLoadModule("/src/chrome/history/transactionLookup.ts");
  await Promise.all([lookupHistoryTransaction("rpc", hash), lookupHistoryGasLimit("rpc", hash)]);
  await applyReceiptToHistory(tx.id, hash, 8453, { ...receipt, blockHash: "early" });
  assert.equal(tx.gasData.gasLimit, "24576");
  await Promise.all([queueAssetChangesBackfill(tx.id), queueAssetChangesBackfill(tx.id)]);
  assert.equal(state.repairs, 0);
  await extracting;
  finish();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(state.extractions, 1);
  assert.equal(state.repairs, 0);
  assert.deepEqual(calls, ["eth_getTransactionByHash", "eth_blockNumber", "eth_getBlockByNumber", "eth_getTransactionReceipt"]);
  await lookupHistoryGasLimit("other-rpc", hash);
  assert.equal(calls.length, 5);
  for (const endpoint of ["missing", "wrong-hash"]) {
    const before = calls.length;
    assert.equal(await lookupHistoryGasLimit(endpoint, hash), undefined);
    assert.equal(await lookupHistoryGasLimit(endpoint, hash), undefined);
    assert.equal(calls.length - before, 2, "missing and mismatched results must not be cached");
  }
  // A later visit still performs Flashblocks revalidation.
  await queueAssetChangesBackfill(tx.id);
  assert.equal(state.repairs, 1);
  delete tx.assetChanges;
  let fail!: () => void;
  trackSettledExtraction(tx.id, 8453, hash, new Promise<void>(resolve => { fail = resolve; }));
  await queueAssetChangesBackfill(tx.id);
  assert.equal(state.repairs, 1);
  fail();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(state.repairs, 2);
  const beforeSigned = calls.length;
  await applyReceiptToHistory(tx.id, hash, 1, receipt, { rpcUrl: "signed", signedGasLimit: 42000n });
  assert.equal(tx.gasData.gasLimit, "42000");
  assert.equal(calls.length, beforeSigned, "a signed limit needs no gas RPC");
  delete tx.gasData;
  assert.equal(await applyReceiptToHistory(tx.id,hash,1,{...receipt,status:"0x0"},
    { rpcUrl: "signed", signedGasLimit: 44000n }),false);
  assert.equal(tx.status,"failed");
  assert.equal(tx.gasData.gasLimit,"44000");
  assert.equal(tx.gasData.gasUsed,"21000");
  assert.equal(calls.length,beforeSigned);
});
