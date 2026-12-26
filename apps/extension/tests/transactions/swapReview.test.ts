import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { encodeBatchCalls } from "../../src/chrome/batch/batchTxEncoding";
import { reviewedBatchCalls, swapReviewGuard } from "../../src/chrome/transactions/swaps/review";

const address = "0x171A14aE53BADb20198DC390c7F944decA5Ff294";
const delegate = "0xCD8a6B04d43c9f12E1319603Ab73881A30dF7a21";
const chainId = 8453;
const calls = ["A", "B"].map(symbol => ({
  origin: "Send " + symbol, favicon: null,
  tx: { from: address, to: "0x74Ec2c8A6094bD732f5Ae413fd804B7558c329bE", data: "0x", value: "0x1", chainId },
}));

test("quote deadlines fail closed and the earliest expiry covers the entire group", (t) => {
  const now = Date.now();
  t.mock.method(Date, "now", () => now);
  for (const reviewExpiresAt of [NaN, Infinity, 0, now, now - 1, now + 0.5]) {
    assert.throws(() => swapReviewGuard([calls[0], { ...calls[1], reviewExpiresAt }])(), /expir/i);
  }
  swapReviewGuard(calls)();
});

// Exercise the real worker coordinators, nonce manager and final callbacks. No signer,
// network, storage or provider calls leave this in-memory fixture.
test("reviewed swaps stop at the irreversible boundary", async (t) => {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const s: any = {};
  Object.assign(globalThis, { __swapReviewTest: s });
  const doubles = `
    const s = globalThis.__swapReviewTest;
    export const isDirectSigningAccount = () => true, assertCurrentMasterAuthorization = () => {};
    export const resolveTank = accountId => ({accountId,group:"seed", address:s.tank, epoch:"epoch"}), assertTank = () => {};
    export const secureHttpTransport = () => () => ({config:{},request:async () => "0x" + s.chainId.toString(16)});
    export const maxUint256 = (1n<<256n)-1n, BASE = 8453, USDC = "usdc";
    export const fundingRoute = () => s.route;
    export const BANKR_SUPPORTED_CHAIN_IDS = new Set([8453,42161]), CHAIN_CONFIG = {};
    export const getRpcUrl = () => "mock", getStoredResolvedChainById = () => ({ rpcUrl: s.rpc ?? "mock", swapUseRpc: s.optedIn });
    export const resolveLockedSwapAccount = () => ({ok:true, account:s.account}),
      resolveLocalSwapPrivateKey = () => "fixture", resolveSwapChain = getStoredResolvedChainById,
      validateLockedSwapTransactions = () => ({ok:true}), getAccountTypeCapabilities = () => ({directSwap:true});
    export const pinnedTxRequest = (_, p) => p, pinnedBatchTxRequest = (_, p) => ({...p, accountId:s.account.id});
    export const getAccountById = () => s.account;
    export const getUnlockedBankrApiKey = () => "fixture", bindPendingBankrCredential = p => p;
    export const beginPendingRequestEffectLease = () => ({ release(){} }),
      guardPendingRequestEffectLease = () => ({beginEffect(){}, settleEffect(){}, releaseIfSafe(){}});
    export const capturePendingRequestAuthorizationCommitSnapshot = () => ({isCurrent: () => true});
    export const assertFeePaymentSignerCurrent = () => {};
    export const enforcePendingRequestAuthorizationAtConfirmation = () => ({authorized:true});
    export const attachClearSignedMetaToHistory = () => {}, processingBundleIds = new Set(),
      activeAbortControllers = new Map(), assertLocalAccountEffectBinding = () => {};
    export const fetchNonceFromRpc = async () => {
      s.onNonceRead?.();
      if (s.failNonce && s.rows.length) throw Error("Nonce unavailable");
      return {nonce: 8};
    };
    export const addTxToHistory = async row => {
      s.rows.push(row);
      if (s.failWrite === s.rows.length) throw Error("Write failed");
    };
    export const discardUnbroadcastTx = async id => {
      s.rows = s.rows.filter(row => row.id !== id);
      return true;
    };
    export const updateTxInHistory = async (id, patch) => {
      if (s.failUpdate && id === s.rows[0].id) throw Error("History unavailable");
      Object.assign(s.rows.find(r => r.id === id),patch);
    };
    export const handleTransactionFailure = id => updateTxInHistory(id,{status:"failed"}),
      handleBatchFailure = handleTransactionFailure;
    export const startReceiptPolling = (id,hash) => s.polls.push(hash),
      applyReceiptToHistory = async (id, txHash) => {
        await updateTxInHistory(id, {status:"failed", txHash}); return false;
      };
    export const fetchReceipt = async () => ({transactionHash: "different", status: "0x1"});
    export const signAndBroadcastTransaction = async (_, tx, rpc, meta, check, swapRoute) => {
      (s.routes ??= []).push(swapRoute);
      s.signs++;
      s.afterSigning?.();
      await check();
      if (s.rejection && s.sent.length === s.rejectAt) throw s.rejection;
      s.sent.push(tx);
      return { txHash: "hash", receipt: s.revert ? {status:"0x0"} : undefined, broadcastUncertain: s.uncertain };
    };
    export const isBroadcastOutcomeUncertain = r => r.broadcastUncertain;
    export const resolveActiveDelegate = () => s.resolution,
      readOnchainDelegate = () => s.read, getOnchainDelegate = () => {throw Error("unexpected auto-repair")};
    export const signEip7702Authorization = () => { s.auths++; return {}; },
      assertAutomaticEip7702AuthorizationAllowed = () => {}, bumpGasForEip7702Auth = (_,gas) => gas;
    export const fetchAndStoreBatchGasData = () => {}, updateBundleStatus = () => {},
      writeResultToStorage = () => {}, BUNDLE_STATUS = {};
    export const authorizePendingLocalBatchBroadcast = (_,account,begin) => {s.beforeEffect?.(); begin();},
      trackAtomicBundleCompletion = () => {};
    export class BankrApiError extends Error {}
    export const submitTransactionDirect = async (_, tx, signal, check) => {
      await check(); s.sent.push(tx); return {status:"pending",transactionHash:"hash"};
    };
    export const authorizePendingBankrSubmit = (_,p,begin) => {s.beforeEffect?.();begin();};
    export const estimateGasLimitWithBuffer = () => undefined;
    export const consumeFeePaymentQuote = () => s.quote, getFeePaymentChainContext = () => ({}),
      assertFeePaymentQuoteChainState = () => {}, getFeeTokenBalance = () => 10n;
    export class PimlicoClient {}
    export const encodeMetaMaskDeleGatorCalls = () => "0x", getUserOperationTypedData = () => ({}),
      typedDataHistoryEntry = x => x, prepareSignatureHistory = x => x, commitSignatureHistory = () => {},
      assertSignatureHistorySession = () => {}, discardSignatureHistory = async () => {s.discarded = true;};
    export const signPreparedUserOperation = () => {s.signs++;s.afterSigning?.();return "fixture";};
    export const submitUserOperationRecoverably = async ({beforeBroadcast}) => {
      const commit = await beforeBroadcast(); commit?.(); s.sent.push("userOp"); throw Error("unexpected submission");
    };
  `;
  const server = await createServer({
    root, configFile: false, server: { middlewareMode: true, hmr: { port: 25_000 + process.pid % 5_000 } },
    optimizeDeps: { noDiscovery: true }, resolve: { alias: { "@": root + "src" } },
    plugins: [{ name: "swap-review-fixture", enforce: "pre",
      resolveId(id, importer) {
        if (importer?.endsWith("/gasTank/funding.ts")) {
          if (/\/(atomic|batch|direct|feePayment|review|batchTxEncoding)$/.test(id)) return;
          return "\0swap-review-effects";
        }
        if (!importer?.match(/\/(swaps\/(prerequisite|direct|localBroadcast|localSequence|atomic|batch|bankrLeg|feePayment)|batch\/batch(Atomic7702Execution|LocalCoordinator)|feePayment\/(batchExecution|executionSupport)|forceInclusion\/nonceManager|eoaExecution\/(signer|authorization))\.ts$/)) return;
        if (/\/(hardware\/accountCapabilities|eoaExecution\/(signer|authorization))$/.test(id)) return;
        if (id === "../../batchTxHandlers") return root + "src/chrome/batch/batchLocalCoordinator.ts";
        if (/\/(swapSubmission|prerequisite|review|broadcastRejection|localBroadcast|localSequence|bankrLeg|historyMetadata|nonceManager|transactionNonce|batchAtomic7702Execution|batchChainMetadata|batchTxEncoding|feePayment\/batchExecution|executionSupport)$/.test(id)) return;
        return "\0swap-review-effects";
      },
      load(id) { if (id === "\0swap-review-effects") return doubles; },
    }],
  });
  t.after(async () => { await server.close(); Reflect.deleteProperty(globalThis, "__swapReviewTest"); });
  const load = (name: string) => server.ssrLoadModule("/src/chrome/transactions/swaps/" + name + ".ts");
  const { handleExecuteSwapDirect: direct } = await load("direct");
  const { handleExecuteSwapAtomicPK: atomic } = await load("atomic");
  const { handleExecuteSwapBatch: batch } = await load("batch");
  const { handleExecuteSwapWithFeeToken: paid } = await load("feePayment");
  const nonce = await server.ssrLoadModule("/src/chrome/forceInclusion/nonceManager.ts");
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const reset = (type = "privateKey") => {
    nonce.clearAllNonces();
    for (const key of Object.keys(s)) delete s[key];
    Object.assign(s, {
      account: { type, id: "test", address }, rows: [], sent: [], polls: [], signs: 0, auths: 0,
      read: {ok:true, delegate}, resolution: {delegate, needsAuthorization:false, onchainDelegate:delegate},
      quote: { chainId, expiresAt: now + 5000, token:{address}, prepared:{approvalAdded:true,maximumTokenCost:1n} },
    });
    return { chainId, chainName: "Base", originalTransactions: calls.map(c => ({...c,reviewExpiresAt:now+1000})),
      reviewedDelegation: { delegate, needsAuth:false, onchainDelegate:delegate } };
  };
  const expire = () => { now += 1000; };
  const next = () => nonce.peekNextNonce(address, chainId);
  const wrapped = encodeBatchCalls(reviewedBatchCalls(calls), address);
  await t.test("same-chain swaps protect the atomic envelope and stop after an unconfirmed private approval", async () => {
    for (const id of [1, 56]) for (const type of ["privateKey", "seedPhrase"]) {
      const plan = reset(type);
      const entries = calls.map((entry, index) => ({
        ...entry, tx: { ...entry.tx, chainId: id }, ...(index && { swapMeta: { sellTokenSymbol: "A", buyTokenSymbol: "B" } }),
      }));
      await atomic({ ...plan, chainId: id, originalTransactions: entries });
      assert.deepEqual(s.routes, ["private"]);
      reset(type);
      const result = await direct(entries, "Network");
      assert.match(result.error, /unconfirmed/);
      assert.deepEqual(s.routes, ["private"]);
      assert.deepEqual(s.polls, ["hash"]);
      reset(type);
      await direct([{ ...entries[1], bridge: { destinationChainId: 10 } }], "Network");
      assert.deepEqual(s.routes, [undefined]);
    }
  });
  await t.test("custom swaps pin the reviewed endpoint and stop if consent changes during signing", async () => {
    for (const mode of ["atomic", "direct"]) for (const change of ["none", "replace", "private"]) {
      const plan = reset();
      s.rpc = "https://rpc.example/first";
      s.optedIn = true;
      const entries = [{ ...calls[0], tx: { ...calls[0].tx, chainId: 1 }, reviewedSwapRpc: s.rpc,
        swapMeta: { sellTokenSymbol: "A", buyTokenSymbol: "B" } }];
      s.afterSigning = () => {
        if (change === "replace") s.rpc = "https://rpc.example/second";
        if (change === "private") s.optedIn = false;
      };
      if (mode === "atomic") await atomic({ ...plan, chainId: 1, originalTransactions: entries });
      else await direct(entries, "Ethereum");
      assert.deepEqual(s.routes, [{ rpcUrl: "https://rpc.example/first" }]);
      assert.equal(s.sent.length, change === "none" ? 1 : 0);
    }
  });
  await t.test("an RPC refusal rolls back only unsent swaps and never replays an accepted approval", async () => {
    const { TransactionBroadcastRejectedError } = await server.ssrLoadModule("/src/chrome/localSigning/broadcastRejection.ts");
    for (const mode of ["atomic", "sequential", "partial"]) {
      const args = reset();
      s.rejection = new TransactionBroadcastRejectedError("Insufficient funds");
      s.rejectAt = mode === "partial" ? 1 : 0;
      const result = mode === "atomic" ? await atomic(args) : await direct(calls, "Base");
      assert.match(result.error, /Insufficient funds/);
      assert.equal(s.sent.length, s.rejectAt);
      assert.equal(await next(), 8 + s.rejectAt);
      if (mode === "partial") {
        assert.equal(result.success, true);
        assert.equal(s.rows[0].txHash, "hash");
        assert.equal(s.rows[1].status, "failed");
      } else {
        assert.equal(result.success, false);
        assert.equal(result.broadcastRejected, true);
        assert.deepEqual(s.rows, []);
        assert.deepEqual(s.polls, []);
      }
    }
  });
  await t.test("Gas Tank rejects stale delegation and batches the reviewed approval and bridge once", async () => {
    const {handleFunding} = await server.ssrLoadModule("/src/chrome/gasTank/funding.ts");
    for (const type of ["privateKey","seedPhrase","bankr"]) {
      const {reviewedDelegation} = reset(type);
      s.chainId = 42161;
      s.tank = "0xa7be5d390c714637AF25C0b1A819bBc0384f1D29";
      const bridge = {sourceChainId:42161,destinationChainId:8453,destinationChainName:"Base",receiverAddress:s.tank};
      const entries = calls.map((call,i)=>({...call,origin:i ? "Gas Tank top up" : "Approve USDC",
        tx:{...call.tx,chainId:42161,value:"0x0", data:i ? "0x12345678" : "0x095ea7b3"},
        ...(i && {bridge, swapMeta:{tankFunding:{recipient:s.tank,kind:"bridge"}}})}));
      s.route = {entries,kind:"bridge",output:"1999000",minimum:"1980000",expiresAt:now+90000};
      const input = {chainId:42161,token:"usdc",amount:"2000000"};
      const base = {accountId:"owner",payerId:"test",from:address};
      const quote = () => handleFunding({...base,action:"quote",input});
      const confirm = (id:string, extra={}) => handleFunding({...base,...input,action:"confirm",id,
        output:s.route.output,minimum:s.route.minimum,batched:true,feeToken:"native",
        ...(type !== "bankr" && {reviewedDelegation,gas:[{gasLimit:"300000",maxFeePerGas:"10",maxPriorityFeePerGas:"1"}]}),...extra});
      if (type !== "bankr") {
        const stale = await quote();
        assert.equal((await confirm(stale.id,{reviewedDelegation:{...reviewedDelegation,delegate:address}})).success,false);
        assert.equal(s.sent.length,0);
      }
      const accepted = await quote();
      const result = await confirm(accepted.id);
      assert.equal(result.success,true,result.error);
      assert.equal(s.sent.length,1);
      assert.equal(s.rows.length,1);
      assert.equal(s.rows[0].tx.data,encodeBatchCalls(reviewedBatchCalls(entries),address).data);
      assert.equal(s.rows[0].origin,"Gas Tank top up");
      assert.equal(s.rows[0].bridge.receiverAddress,s.tank);
      assert.equal(s.rows[0].swapMeta.tankFunding.recipient,s.tank);
      assert.equal((await confirm(accepted.id)).success,false);
    }
  });
  await t.test("Bankr rejects a wrapper that differs from the reviewed calls", async () => {
    reset("bankr");
    for (const change of [{value:"0x3"}, {to:delegate}, {data:"0xabcd"}]) {
      const result = await batch({...wrapped,...change}, calls, chainId, "Base");
      assert.match(result.error, /reviewed calls/);
    }
    assert.equal(s.sent.length, 0);
    s.failUpdate = true;
    const result = await batch(wrapped, calls, chainId, "Base");
    assert.match(result.error, /history update/);
    assert.equal(s.sent.length, 1);
    assert.deepEqual(s.polls, ["hash"]);
  });

  for (const type of ["privateKey", "seedPhrase"]) {
    await t.test(type + " stops on synchronous revert, uncertain hash or post-send history error", async () => {
      for (const mode of ["revert", "uncertain", "failUpdate"]) {
        reset(type);
        s[mode] = true;
        const result = await direct(calls, "Base");
        assert.match(result.error, /reverted|unconfirmed|history update/);
        assert.equal(s.sent.length, 1);
        assert.equal(s.rows[1].status, "failed");
        if (mode === "revert") assert.equal(s.rows[0].txHash, "hash");
        else assert.deepEqual(s.polls, ["hash"]);
        assert.equal(await next(), 9);
      }
    });
    await t.test(type + " releases preparation reservations and preserves the original failure", async () => {
      for (const fail of ["failNonce", "failWrite", "failUpdate"]) {
        reset(type);
        if (fail === "failNonce") s.failNonce = true;
        else s.failWrite = 3;
        s.failUpdate = fail === "failUpdate";
        await assert.rejects(direct([...calls,calls[0]], "Base"), /Nonce unavailable|Write failed/);
        s.failNonce = false;
        assert.equal(s.sent.length, 0);
        assert.equal(await next(), 8);
        assert.ok(s.rows.slice(s.failUpdate ? 1 : 0).every((row: any) => row.status === "failed"));
      }
    });
    await t.test(type + " expiry during preparation creates no Activity row or nonce gap", async () => {
      for (const duringRead of [false, true]) {
        const plan = reset(type);
        if (duringRead) s.onNonceRead = expire;
        else expire();
        await assert.rejects(direct(plan.originalTransactions, "Base"), /expired/);
        assert.equal(s.signs, 0);
        assert.deepEqual(s.rows, []);
        assert.equal(await next(), 8);
      }
    });
    await t.test(type + " rechecks after local signing and releases unused nonces", async () => {
      const plan = reset(type);
      s.afterSigning = expire;
      const result = await direct(plan.originalTransactions, "Base");
      assert.match(result.error, /expired/);
      assert.equal(s.sent.length, 0);
      assert.equal(await next(), 8);
      assert.ok(s.rows.every((row: any) => row.status === "failed"));
    });
  }
  await t.test("GridPlus rechecks quote expiry after the final device guard", async () => {
    const plan = reset("gridplus");
    const { broadcastSwapTxLocal } = await load("localBroadcast");
    const signer = {
      async signAndBroadcast(tx: unknown, _rpc: unknown, _meta: unknown, prepare: () => Promise<() => void>) {
        const commit = await prepare();
        expire();
        commit();
        s.sent.push(tx);
      },
    };
    s.rows.push({ id: "device" });
    const result = await broadcastSwapTxLocal("device", calls[0], s.account, signer, 8,
      "mock", undefined, undefined, swapReviewGuard(plan.originalTransactions));
    assert.match(result.error, /Quotes expired/);
    assert.equal(s.sent.length, 0);
  });
  await t.test("rollback does not rewind another pending send", async () => {
    reset();
    nonce.reserveNonce(address, chainId, 8);
    nonce.reserveNonce(address, chainId, 9);
    nonce.releaseUnusedNonce(address, chainId, 8);
    assert.equal(await next(), 10);
  });
  await t.test("no implicit authorization or delegate substitution on worker resolution", async () => {
    for (const change of [{delegate:address}, {needsAuthorization:true}, {onchainDelegate:null}]) {
      const plan = reset();
      Object.assign(s.resolution, change);
      assert.match((await atomic(plan)).error, /delegation changed/);
      assert.equal(s.signs + s.auths + s.sent.length, 0);
    }
  });
  await t.test("atomic checks delegation before authorization and after signing, including RPC failure", async () => {
    for (const read of [{ok:false}, {ok:true,delegate:null}, {ok:true,delegate:address}]) {
      for (const late of [false,true]) {
        const plan = reset();
        if (late) s.afterSigning = () => { s.read = read; };
        else s.read = read;
        assert.match((await atomic(plan)).error, /delegation changed/);
        assert.equal(s.signs, Number(late));
        assert.equal(s.auths + s.sent.length, 0);
      }
    }
    const setup = reset();
    const authorization = { ...setup, reviewedDelegation: {delegate, needsAuth:true, onchainDelegate:null} };
    s.resolution = {delegate, needsAuthorization:true, onchainDelegate:null};
    s.read = {ok:true,delegate:null};
    assert.equal((await atomic(authorization)).error, undefined);
    assert.equal(s.auths, 1);
    assert.equal(s.sent.length, 1);
    const valid = reset();
    assert.equal((await atomic(valid)).error, undefined);
    assert.equal(s.sent.length, 1);
    assert.equal(s.auths, 0);
  });
  await t.test("atomic and Bankr submissions recheck after final async authorization", async () => {
    for (const path of ["atomic", "bankr", "bankrBatch"]) {
      const plan = reset(path === "atomic" ? "seedPhrase" : "bankr");
      s.beforeEffect = expire;
      const result = path === "atomic" ? await atomic(plan) : path === "bankr"
        ? await direct(plan.originalTransactions, "Base")
        : await batch(wrapped, plan.originalTransactions, chainId, "Base");
      assert.match(result.error, /expired/, path);
      assert.equal(s.sent.length, 0);
    }
  });
  await t.test("fee-token submission enforces both the trade and fee quote after signing", async () => {
    for (const feeFirst of [false,true]) {
      const plan = reset();
      if (feeFirst) s.quote.expiresAt = now + 500;
      s.afterSigning = () => { now += feeFirst ? 500 : 1000; };
      const result = await paid({...plan, requestId:"r", quoteId:"q"});
      assert.match(result.error, feeFirst ? /Fee-token quote expired/ : /Quotes expired/);
      assert.equal(s.sent.length, 0);
      assert.equal(s.discarded, true);
    }
  });
});
