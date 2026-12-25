import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

function setup() {
  let respond!: (result?: object) => void;
  const chrome = { runtime: { sendMessage(_message: object, callback: typeof respond) { respond = callback; } } };
  const writes: unknown[] = [];
  const modules: Record<string, unknown> = {
    react: { useEffect: (effect: () => void) => effect(), useState: (value: unknown) => [value, (next: unknown) => writes.push(next)] },
    "@/sounds/soundManager": { playInteractionSound() {} },
  };
  function load(path: string) {
    const source = readFileSync(new URL("../../src/" + path + ".ts", import.meta.url), "utf8");
    const code = ts.transpileModule(source, { compilerOptions: {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
    }}).outputText;
    const exports: Record<string, any> = {};
    vm.runInNewContext(code, { exports, chrome, setTimeout() {}, require: (id: string) => modules[id] });
    return exports;
  }
  modules["@/chrome/walletConnectSigner/rejection"] = load("chrome/walletConnectSigner/rejection");
  const review = load("app/hooks/useWalletConnectReview");
  modules["./useWalletConnectReview"] = modules["@/app/hooks/useWalletConnectReview"] = review;
  const navigation = load("app/hooks/useResolvedTransactionNavigation");
  modules["@/app/hooks/useResolvedTransactionNavigation"] = navigation;
  const { useBatchActions } = load("components/BatchConfirmation/useBatchActions");
  const confirmed: unknown[] = [];
  const submit = (options: object) => useBatchActions({
    batchRequest: { id: "bundle", params: { calls: [{}] } }, decodedFunctionNames: {},
    isInSidePanel: true, accountType: "seedPhrase", isLocalSigningAccount: true,
    feePaymentToken: "native", onConfirmed: (submission?: unknown) => confirmed.push(submission),
    ...options,
  }).handleConfirm();
  return { navigation, submit, confirmed, writes, reply: (result?: object) => respond(result) };
}

test("regular batch owns queue removal until acceptance, and missing worker replies never navigate", async () => {
  const h = setup();
  await h.submit({});
  assert.ok(h.navigation.awaitingBatchSubmission.has("bundle"));
  h.reply();
  assert.equal(h.navigation.awaitingBatchSubmission.size, 0);
  assert.equal(h.confirmed.length, 0);
  assert.equal(h.writes.at(-1), "error");
  await h.submit({});
  h.reply({success:true});
  assert.equal(h.confirmed.length, 1);
  assert.equal(h.navigation.awaitingBatchSubmission.size, 0);
  await h.submit({isInSidePanel:false});
  h.reply({success:true});
  assert.equal(h.confirmed.length, 1);
  assert.equal(h.writes.at(-1), "sent");
});

test("persistent cross-dapp submission passes the actual attempt promise, preserving device prompts", async () => {
  for (const accountType of ["seedPhrase", "gridplus"]) {
    const h = setup();
    let resolve!: (response: object) => void;
    const submission = new Promise<object>(done => { resolve = done; });
    const done = h.submit({accountType, customConfirmHandler: () => submission});
    if (accountType === "gridplus") {
      assert.equal(h.navigation.awaitingDeviceBatch.get("bundle"), submission);
      assert.equal(h.confirmed.length, 0);
    } else assert.equal(h.confirmed[0], submission);
    resolve({success:true,txIds:["bundle:unique"]});
    await done;
    assert.equal(h.navigation.awaitingDeviceBatch.size, 0);
    assert.equal(h.confirmed.length, 1);
    assert.equal(h.confirmed[0], submission);
  }
});

test("rejection navigation matches both family and ID and clears stale selections", async () => {
  const { navigateAdjacentRequest } = await import("../../src/app/hooks/adjacentRequest");
  const items = ["crossDappBatch","tx","batch","sig","permission"].map(type => ({
    type, request: { id: "shared", type },
  })) as unknown as Parameters<typeof navigateAdjacentRequest>[0];
  const selected = {tx:"shared", batch:"shared", sig:"shared", permission:"shared"};
  const writes: unknown[] = [];
  const set = (request: unknown) => { if (request) writes.push(request); };
  const setters = {tx:set, batch:set, sig:set, permission:set};
  const change = (view: string) => writes.push(view);
  assert.ok(navigateAdjacentRequest(items,"batchTxConfirm",selected,setters,change));
  assert.deepEqual(writes.splice(0), [items[1].request, "txConfirm"]);
  assert.ok(navigateAdjacentRequest(items,"txConfirm",selected,setters,change));
  assert.deepEqual(writes.splice(0), ["crossDappBatchConfirm"]);
  assert.ok(navigateAdjacentRequest(items,"crossDappBatchConfirm",selected,setters,change));
  assert.deepEqual(writes.splice(0), [items[1].request,"txConfirm"]);
  assert.ok(!navigateAdjacentRequest(items.slice(0,1),"crossDappBatchConfirm",selected,setters,change));
  assert.ok(!navigateAdjacentRequest(items,"txConfirm",{...selected,tx:"missing"},setters,change));
  assert.deepEqual(writes, []);
});

test("remote batch navigation uses the phone sequence row or immediate Activity fallback", async () => {
  for (const remoteHistoryId of ["remote-uuid", undefined]) {
    const h = setup();
    const targets: unknown[] = [];
    await h.submit({accountType: "walletConnect", isLocalSigningAccount: false,
      onConfirmed: (submission?: unknown, id?: string) => targets.push([submission, id])});
    assert.equal(h.navigation.awaitingBatchSubmission.has("bundle"), true);
    h.reply({success: true, remoteHistoryId});
    assert.deepEqual(targets, [[undefined, remoteHistoryId]]);
    assert.equal(h.navigation.awaitingBatchSubmission.has("bundle"), false);
  }
  const app = readFileSync(new URL("../../src/App.tsx", import.meta.url), "utf8");
  assert.match(app, /if \(batchAccountType === "walletConnect"\) openSubmittedTransaction\(remoteHistoryId\)/);
});

test("one-call direct execution stays independent from atomic staging and cleanup", () => {
  const source = readFileSync(new URL("../../src/hooks/useBatchPlan.ts", import.meta.url), "utf8");
  const code = ts.transpileModule(source, {compilerOptions:{
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
  }}).outputText;
  for (const accountType of ["privateKey", "seedPhrase"]) {
    const exports: Record<string, any> = {};
    let resolved: unknown;
    let reply!: (result: unknown) => void;
    const react = {
      useEffect: (effect: () => void) => effect(),
      useState: (initial: unknown) => [initial ?? resolved, (next: unknown) => { resolved = next; }],
    };
    const chrome = {runtime: {sendMessage(_message: unknown, callback: typeof reply) { reply = callback; }}};
    vm.runInNewContext(code, {exports, chrome, require: (id: string) => id === "react" ? react :
      {supportsEoa7702Execution: () => true}});
    const read = (chainId: number, singleDirect = true) => exports.useBatchPlan({
      accountType, accountId: "local", chainId, requestId: "one", singleDirect,
    });
    assert.equal(read(1).strategy, "auto-sequential");
    assert.equal(read(1).editingStrategy, "loading");
    reply({success: true, delegate: "0x1234", needsAuthorization: true});
    const eligible = read(1);
    assert.equal(eligible.editingStrategy, "atomic-7702");
    assert.equal(eligible.strategy, "auto-sequential");
    assert.equal(eligible.delegate, null);
    assert.equal(eligible.needsAuthorization, false);
    assert.equal(read(2).editingStrategy, "loading");
    reply({success: false});
    assert.equal(read(2).editingStrategy, "auto-sequential");
    assert.equal(read(1, false).strategy, "loading");
    reply({success: true, delegate: "0x1234", needsAuthorization: true});
    assert.equal(read(1, false).strategy, "atomic-7702");
  }
  const screen = readFileSync(new URL("../../src/components/BatchConfirmation/BatchTransactionConfirmation.tsx", import.meta.url), "utf8");
  assert.match(screen, /const canSplitBatch = [^;]*calls.length > 1/);
  assert.match(screen, /const showAddToBatch = [^;]*editingStrategy === "atomic-7702"/);
  assert.match(screen, /batchStrategy: batchPlan.editingStrategy/);
});
