import assert from "node:assert/strict";
import test from "node:test";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { getSwapSubmissionKind } from "../../src/components/Swap/swapSubmissionModel";
import { hasAccountTypeCapability } from "../../src/chrome/hardware/accountCapabilities";

test("hardware plans stay sequential, native-funded and account-bound", async () => {
  const state = { encodes: 0, delegationReads: 0 };
  Object.assign(globalThis, { __hardwareSwapUi: state });
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
  const server = await createServer({ root, configFile: false, define: { __WALLETCHAN_FIREFOX_BUILD__: "false" },
    server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true },
    resolve: { alias: { "@": path.join(root, "src") } },
    plugins: [{ name: "hardware-plan-boundaries", enforce: "pre",
      resolveId(source, importer) {
        if (!importer?.endsWith("/Swap/swapBatchPlan.ts")) return;
        if (source.endsWith("/chrome/batchTxHandlers")) return "\0hw-encode";
        if (source === "./swapViewUtils") return "\0hw-delegate";
      },
      load(id) {
        const state = "const s = globalThis.__hardwareSwapUi;";
        if (id === "\0hw-encode") return state + "export const encodeBatchCalls = () => { s.encodes++; return { to: 'batch', data: '0x', value: '0x0' }; };";
        if (id === "\0hw-delegate") return state + "export const resolveSwapDelegate = async () => { s.delegationReads++; return { delegateAddress: '0x1234' }; };";
      },
    }],
  });
  try {
    const { buildSwapBatchPlan } = await server.ssrLoadModule("/src/components/Swap/swapBatchPlan.ts");
    const transactions = [0, 1].map(() => ({ tx: { from: "0xfrom", to: "0xto", data: "0x", value: "0x0", chainId: 8453 }, origin: "Swap" }));
    for (const accountType of ["ledger", "trezor", "keycardShell"] as const) {
      for (const isBridge of [false, true]) assert.equal(getSwapSubmissionKind(accountType, isBridge), "walletExecution");
      const plan = await buildSwapBatchPlan({ transactions, accountType, accountId: accountType, chainId: 8453, fromAddress: "0xfrom" });
      assert.deepEqual(plan, { batchTx: null, delegation: null });
      assert.equal(hasAccountTypeCapability(accountType, "feeTokenExecution"), false);
      assert.equal(hasAccountTypeCapability(accountType, "erc5792Batch"), false);
    }
    assert.equal(state.encodes, 0); assert.equal(state.delegationReads, 0);
    // Keep existing Bankr/local atomic behavior independent of hardware support.
    for (const accountType of ["bankr", "privateKey", "seedPhrase", "gridplus"]) {
      const plan = await buildSwapBatchPlan({ transactions, accountType, accountId: accountType, chainId: 8453, fromAddress: "0xfrom" });
      assert.ok(plan.batchTx);
      assert.equal(Boolean(plan.delegation), accountType !== "bankr");
    }
    const { executePreparedSwap } = await server.ssrLoadModule("/src/components/Swap/executePreparedSwap.ts");
    const messages: any[] = []; const toasts: any[] = [];
    const priorChrome = globalThis.chrome;
    globalThis.chrome = { runtime: { sendMessage: (message: unknown, resolve: (result: unknown) => void) => {
      messages.push(message); resolve({ success: true, txIds: ["approval"], error: "Second transaction rejected" });
    } } } as unknown as typeof chrome;
    try {
      const result = await executePreparedSwap({ transactions, batchTx: null, delegation: null,
        accountLock: { accountId: "hardware", fromAddress: "0xfrom" }, gasEstimates: [{ gasLimit: "100000", maxFeePerGas: "200", maxPriorityFeePerGas: "10" }],
        noteRequestId: "original-review", feePaymentRequestId: "review", feePaymentToken: "native", feePaymentQuoteId: null, chainId: 8453, chainName: "base", toast: (toast: unknown) => toasts.push(toast) });
      assert.equal(result.txId, "approval");
      assert.equal(messages[0].type, "executeSwapDirect");
      assert.equal(messages[0].noteRequestId, "original-review");
      assert.equal(messages[0].accountId, "hardware");
      assert.equal(messages[0].fromAddress, "0xfrom");
      assert.equal(messages[0].gasEstimates[0].gasLimit, "100000");
      assert.equal(toasts[0].status, "warning");
      assert.match(toasts[0].description, /Second transaction rejected/);
    } finally { globalThis.chrome = priorChrome; }
  } finally { await server.close(); delete (globalThis as any).__hardwareSwapUi; }
});
