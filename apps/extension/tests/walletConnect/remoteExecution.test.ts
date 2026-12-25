import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

const address = "0x" + "a".repeat(40);
const to = "0x" + "b".repeat(40);
const hash = "0x" + "1".repeat(64);
const account = { id: "phone", type: "walletConnect", sessionBinding: "binding", address };

test("connected wallet execution, receipt ordering, partial rejection and restart", async () => {
  const events: string[] = [];
  const activity: any[] = [];
  const writes: any[] = [];
  let failAt = 0;
  let count = 0;
  let restored: any;
  let native = false;
  let refreshedMode = "";
  let authorized = true;
  let status: any = {};
  let result: any = {};
  let flights: any[] = [];
  let phoneResult: any;
  const state = {
    account, events, activity, timeout: false, receiptStatus: "0x1",
    restore: async (request: any) => { restored = request; },
    discard: async (id: string) => { assert.equal(activity.pop().id, id); },
    authorize: async () => ({ authorized, error: "Revoked" }),
    query: async ([id]: string[]) => {
      assert.equal(id, "phone-id");
      return phoneResult;
    },
    send: async (params: any[], beforeDispatch: () => Promise<void>) => {
      await beforeDispatch();
      events.push("prompt");
      if (++count === failAt) throw new Error("Rejected in the connected wallet");
      if (native) {
        assert.equal(params[0].atomicRequired, true);
        assert.equal(params[0].id, undefined);
        return { id: "phone-id" };
      }
      return hash;
    },
    mode: () => native ? "atomic" : "sequential",
    refresh: async (id: string, signer: string, supports: (chain: number) => boolean | undefined) => {
      assert.equal(id, account.id);
      assert.equal(signer, address);
      assert.equal(supports(10), undefined);
      refreshedMode = supports(1) ? "native" : "sequential";
    },
    status: () => status,
    update: async (_: string, changes: any) => { Object.assign(status, changes); },
    write: async (key: string, value: any) => writes.push({ key, value }),
    flights: () => flights,
    tx: () => result,
  };
  const prior = (globalThis as any).chrome;
  Object.assign(globalThis, { __remote: state, chrome: {
    storage: { local: { get: async () => ({}) } }, runtime: { sendMessage: async () => {} },
  } });
  const mocks: Record<string, string> = {
    "./pairing": "export const signerFor=async(a,c,method)=>method==='wallet_getCallsStatus'?s.query:s.send",
    "./capabilities": "export const planRemoteBatch=s.mode",
    "./tracking": "export const trackRemoteBundle=async()=>s.events.push('track')",
    "./flights": "export const beginFlight=async()=>{},finishFlight=async()=>{},interruptedFlights=s.flights",
    "@/lib/chains": "export const getStoredRpcUrl=async()=>'mock'",
    "../accounts/repository": "export const getAccountById=async()=>s.account",
    "../batch/bundleStatusStorage": "export const getBundleStatus=s.status,updateBundleStatus=s.update,getBundleStatuses=async()=>[]",
    "../history/receiptTransport": "export const toBundleReceipt=r=>r",
    "../provider/batchValidation": "export const validateWalletSendCallsPayload=()=>({valid:true})",
    "../requests/pendingRequestLifecycle": "export const enforcePendingRequestAuthorizationAtConfirmation=s.authorize",
    "../requests/pendingRequestResolution": "export const beginPendingRequestEffectLease=()=>({release(){}})",
    "../requests/pendingBatchTxStorage": "export const refreshRemoteBatchModes=s.refresh,savePendingBatchTxRequest=s.restore,removePendingBatchTxRequest=async()=>{},getPendingBatchTxRequestById=async()=>null",
    "../requests/pendingTxStorage": "export const getPendingTxRequestById=async()=>null",
    "../requests/pendingSignatureStorage": "export const getPendingSignatureRequestById=async()=>null",
    "../transactions/runtime": "export const writeResultToStorage=s.write",
    "../txHistoryStorage": "export const discardRejectedWalletTransaction=s.discard,getTxById=s.tx,addTxToHistory=async tx=>s.activity.push(tx),updateTxInHistory=async()=>{}",
    "../forceInclusion/receiptPoller": "export const startReceiptPolling=()=>s.events.push('poll'),applyReceiptToHistory=async()=>true",
    "../forceInclusion/receiptRpc": `export const fetchReceipt=async(_,transactionHash)=>({transactionHash,status:s.receiptStatus});
      export const fetchTxByHash=async(_,hash)=>({hash,from:s.account.address,to:'${to}',value:'0x0',input:'0x'})`,
    "../transactions/swaps/prerequisite": "export const waitForPrerequisite=async(_,hash)=>{s.events.push('receipt');if(s.timeout)return null;return {transactionHash:hash,status:'0x1'}}",
  };
  const vite = await createServer({
    configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true },
    plugins: [{ name: "offline", enforce: "pre",
      resolveId(id) { if (Object.hasOwn(mocks, id)) return "\0mock:" + id; },
      load(id) { if (id.startsWith("\0mock:")) return "const s=globalThis.__remote;" + mocks[id.slice(6)]; },
    }],
  });
  try {
    const { executeRemoteSequence } = await vite.ssrLoadModule("/src/chrome/walletConnectSigner/sequence.ts");
    const leg = { tx: { from: address, to, chainId: 1, data: "0x", value: "0" }, origin: "Swap" };
    const bridge = { destinationChainId: 10 };
    const success = await executeRemoteSequence(account, [leg, { ...leg, bridge }], "Ethereum");
    assert.equal(success.success, true);
    assert.deepEqual(events, ["prompt", "receipt", "prompt", "poll"]);
    assert.deepEqual(activity[1].bridge, bridge);
    assert.equal(activity[1].tx.nonce, undefined);
    const expired = await executeRemoteSequence(account, [{ ...leg, reviewExpiresAt: 1 }], "Ethereum");
    assert.equal(expired.success, false);
    assert.equal(count, 2);

    const { confirmRemoteBatch } = await vite.ssrLoadModule("/src/chrome/walletConnectSigner/batch.ts");
    const batch = { id: "local", chainId: 1, accountId: account.id, accountAddress: address,
      remoteMode: "sequential", params: { chainId: "0x1", calls: [{ to }, { to }, { to }] } };
    status = { chainId: 1, status: 100 };
    failAt = 4;
    assert.equal((await confirmRemoteBatch(batch)).success, false);
    assert.equal(count, 4);
    assert.equal(status.status, 100);
    assert.equal(status.receipts.length, 1);
    assert.equal(writes.length, 0);
    assert.equal(activity.length, 3);
    assert.equal(restored.params.calls.length, 2);
    assert.equal(restored.remoteCompleted, 1);
    assert.equal((await confirmRemoteBatch(batch)).success, false);
    assert.equal(count, 4);
    const resumed = await confirmRemoteBatch(restored);
    assert.equal(resumed.success, true);
    assert.equal(resumed.remoteHistoryId, activity[4].id);
    assert.equal(count, 6);
    assert.equal(status.receipts.length, 3);
    assert.equal(status.status, 200);
    assert.equal(activity.length, 5);
    native = true;
    status = { chainId: 1, status: 100 };
    const atomic = { ...batch, remoteMode: "atomic", params: { ...batch.params, atomicRequired: true } };
    authorized = false;
    assert.equal((await confirmRemoteBatch(atomic)).success, false);
    assert.equal(count, 6);
    authorized = true;
    failAt = 7;
    writes.length = 0;
    assert.equal((await confirmRemoteBatch(atomic)).success, false);
    assert.equal(writes.length, 0);
    assert.equal(restored.params.calls.length, 3);
    assert.equal(status.status, 100);
    const accepted = await confirmRemoteBatch(restored);
    assert.equal(accepted.success, true);
    assert.equal(accepted.remoteHistoryId, undefined);
    assert.equal(status.remote.id, "phone-id");
    assert.equal(status.atomic, true);
    assert.equal(count, 8);

    const { resumeSignerRequests } = await vite.ssrLoadModule("/src/chrome/walletConnectSigner/recovery.ts");
    flights = ["tx","sig","batchTx"].map(kind => ({ id: "local", kind, accountId: account.id }));
    result = { accountType: "walletConnect", accountId: account.id, txHash: hash };
    writes.length = 0;
    await resumeSignerRequests();
    assert.equal(writes[0].value.txHash, hash);
    assert.equal(writes[1].value.success, false);
    assert.equal(writes[2].value.success, true);
    const { trackRemoteBundle } = await vite.ssrLoadModule("/src/chrome/walletConnectSigner/tracking.ts");
    phoneResult = { id: "phone-id", status: 200, chainId: "0x1", atomic: true, receipts: [{transactionHash: hash}] };
    status.id = "local";
    status.remote.binding = "old";
    await trackRemoteBundle("local");
    assert.equal(status.status, 100);
    status.remote.binding = account.sessionBinding;
    await trackRemoteBundle("local");
    assert.equal(status.status, 200);
    assert.equal(status.receipts[0].transactionHash, hash);
    assert.equal(status.remote, undefined);
    const { callFingerprint } = await vite.ssrLoadModule("/src/chrome/walletConnectSigner/payload.ts");
    const { verifyRemoteReceipt } = await vite.ssrLoadModule("/src/chrome/walletConnectSigner/receipt.ts");
    result.remoteCallFingerprint = callFingerprint(address, to, "0", "0x");
    assert.equal(await verifyRemoteReceipt("local", hash, "mock"), true);
    result.remoteCallFingerprint = callFingerprint(address, to, "1", "0x");
    assert.equal(await verifyRemoteReceipt("local", hash, "mock"), false);
    assert.equal(count, 8);

    // Stale transport, e.g. a live namespace update between pairing and confirmation.
    native = false;
    status = { id: "local", status: 100, chainId: 1 };
    const changed = await confirmRemoteBatch({ ...batch, remoteMode: "native" });
    assert.equal(changed.success, false);
    assert.equal(refreshedMode, "sequential");
    assert.equal(count, 8);

    // Lose the receipt after broadcast. Never classify a known hash as offchain failure.
    state.timeout = true;
    const single = { ...batch, params: { ...batch.params, calls: [{ to }] } };
    for (const [request, receiptStatus, expected] of [
      [single, "0x1", 200], [single, "0x0", 500], [batch, "0x1", 600],
    ] as const) {
      const before = count;
      status = { id: "local", chainId: 1, status: 100 };
      assert.equal((await confirmRemoteBatch(request)).success, true);
      assert.equal(status.status, 100);
      assert.equal(status.txHash, hash);
      assert.equal(status.remoteSequence.tracking, true);
      assert.equal(writes.at(-1).value.success, true);
      // Restart between the hash write and the timeout handoff.
      delete status.remoteSequence.tracking;
      flights = [{ kind: "batchTx", id: "local", accountId: account.id }];
      await resumeSignerRequests();
      assert.equal(status.remoteSequence.tracking, true);
      assert.equal(status.status, 100);
      state.receiptStatus = receiptStatus;
      const fingerprint = status.remoteSequence.fingerprint;
      status.remoteSequence.fingerprint = "wrong";
      await trackRemoteBundle("local");
      assert.equal(status.status, 100);
      status.remoteSequence.fingerprint = fingerprint;
      await trackRemoteBundle("local");
      assert.equal(status.status, expected);
      assert.equal(status.receipts.length, 1);
      assert.equal(status.remoteSequence, undefined);
      assert.equal(count, before + 1);
    }
  } finally {
    await vite.close();
    (globalThis as any).chrome = prior;
    delete (globalThis as any).__remote;
  }
});
