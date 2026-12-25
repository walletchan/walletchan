import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

test("native review keeps a rejected request mounted across queue removal and restoration", async () => {
  const txRequest = { id: "request", tx: { to: "0x1" } };
  let pendingTxRequests = [txRequest];
  let changed!: (changes: object, area: string) => void;
  let respond!: (result: object) => void;
  let navigations = 0;
  const writes: unknown[] = [];
  const window = { addEventListener() {}, removeEventListener() {} };
  const chrome = {
    runtime: { sendMessage(_request: object, callback: typeof respond) { respond = callback; } },
    storage: {
      local: { get: async () => ({ pendingTxRequests }) },
      onChanged: { addListener(listener: typeof changed) { changed = listener; } },
    },
  };
  const modules: Record<string, unknown> = {
    react: {
      useState: (value: unknown) => [value, (next: unknown) => writes.push(next)],
      useRef: (current: unknown) => ({ current }),
      useEffect: (effect: () => void) => effect(),
    },
    "@/sounds/soundManager": { playInteractionSound() {} },
  };
  function load(path: string) {
    const source = readFileSync(new URL("../../src/" + path + ".ts", import.meta.url), "utf8");
    const code = ts.transpileModule(source, { compilerOptions: {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
    }}).outputText;
    const exports: Record<string, any> = {};
    vm.runInNewContext(code, { exports, chrome, window, document: window, require: (id: string) => modules[id] });
    return exports;
  }
  const review = load("app/hooks/useWalletConnectReview");
  modules["./useWalletConnectReview"] = modules["@/app/hooks/useWalletConnectReview"] = review;
  const navigation = load("app/hooks/useResolvedTransactionNavigation");
  modules["@/app/hooks/useResolvedTransactionNavigation"] = navigation;
  const { useTransactionActions } = load("components/TransactionConfirmation/useTransactionActions");
  const onResolved = () => { navigations++; };
  navigation.useResolvedTransactionNavigation({ enabled: true, requestId: txRequest.id, onResolved });
  const actions = useTransactionActions({ txRequest, accountType: "seedPhrase", isInSidePanel: true,
    feePaymentToken: "native", nonce: null, onConfirmed: onResolved });
  await actions.handleConfirm();
  pendingTxRequests = [];
  changed({ pendingTxRequests: {} }, "local");
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(navigations, 0);
  pendingTxRequests = [txRequest];
  changed({ pendingTxRequests: {} }, "local");
  respond({ success: false, error: "Insufficient funds" });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(navigations, 0);
  assert.deepEqual(writes.slice(-2), ["Insufficient funds", "error"]);
  assert.equal(navigation.awaitingNativeBroadcast.size, 0);
  pendingTxRequests = [];
  changed({ pendingTxRequests: {} }, "local");
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(navigations, 1);
});
