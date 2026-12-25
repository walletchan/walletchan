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
