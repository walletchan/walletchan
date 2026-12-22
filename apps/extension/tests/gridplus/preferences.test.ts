import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as policy from "../../src/chrome/gridplus/executionPolicy";
import { decodeGridPlusAccount } from "../../src/chrome/gridplus/codecs";
import { runPendingRequestResolution } from "../../src/chrome/requests/pendingRequestResolution";
import { withStorageLock, WALLET_SECRET_OPERATION_LOCK_KEY } from "../../src/chrome/storage/lock";

const account = { id: "gridplus-1", type: "gridplus" as const, deviceId: "pairing-1", walletUid: "ab".repeat(32),
  hdPath: "m/44'/60'/0'/0/0", hdIndex: 0, address: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266", createdAt: 1 };
async function load(path: string, mocks: Record<string, unknown>, earlyExit = false, globals: Record<string, unknown> = {}) {
  const source = await readFile(new URL(`../../src/chrome/${path}.ts`, import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} as any };
  runInNewContext(`(function(require,module,exports) { ${code}\n})`, globals)((name: string) => {
    if (earlyExit && !(name in mocks)) return {};
    assert.ok(name in mocks, `Unexpected dependency ${name}`);
    return mocks[name];
  }, module, module.exports);
  return module.exports;
}
async function harness() {
  const state = { accounts: [structuredClone(account)] as any[], epoch: "live", unlocked: true, saves: 0, rejected: [] as string[],
    broadcasts: [] as unknown[], pending: { id: "preference-batch", accountId: account.id, accountType: "gridplus" } as any, failSave: false };
  const module = await load("gridplus/preferences", {
    "../accounts/repository": { ACCOUNTS_LOCK_KEY: "preference-test-storage", getAccounts: async () => structuredClone(state.accounts),
      saveAccounts: async (rows: any[]) => { if (state.failSave) throw Error("storage failure"); state.accounts = rows; state.saves++; } },
    "../storageLock": { withStorageLock, WALLET_SECRET_OPERATION_LOCK_KEY },
    "./repository": { gridPlusSigningEpoch: () => { if (!state.unlocked) throw Error("locked"); return state.epoch; } },
    "../authTransition": { isCurrentAuthCeremonyEpoch: (epoch: string) => state.unlocked && epoch === state.epoch },
    "./executionPolicy": policy,
    "../requests/pendingBatchTxStorage": { getPendingBatchTxRequestById: async () => state.pending },
    "../requests/pendingRequestResolution": { runPendingRequestResolution },
    "../batch/batchRequestStatusHandlers": { handleRejectBatchTransaction: async (id: string) => { state.rejected.push(id); state.pending = null; return { success: true }; } },
  }, false, { chrome: { runtime: { sendMessage: async (message: unknown) => { state.broadcasts.push(message); } } } });
  return { state, set: (input: Record<string, unknown>) => module.setGridPlus7702Preference(input) };
}

test("legacy Gridplus accounts stay enabled; optional opt-out survives decoding and rejects malformed values", () => {
  assert.equal(decodeGridPlusAccount(account).eip7702Disabled, undefined);
  for (const value of [false, true]) assert.equal(decodeGridPlusAccount({ ...account, eip7702Disabled: value }).eip7702Disabled, value);
  for (const value of [null, 0, "false", {}, []]) assert.throws(() => decodeGridPlusAccount({ ...account, eip7702Disabled: value }));
});

test("preference is account-wide and preserves every other wallet record", async () => {
  const h = await harness();
  const others = ["privateKey", "seedPhrase", "bankr", "ledger", "trezor", "safe", "impersonator"].map(type => ({ id: type, type }));
  h.state.accounts.push(...others, { ...account, id: "other-gridplus" });
  assert.equal((await h.set({ accountId: account.id, enabled: false })).success, true);
  assert.equal(h.state.accounts[0].eip7702Disabled, true);
  assert.deepEqual(h.state.accounts.slice(1), [...others, { ...account, id: "other-gridplus" }]);
  assert.equal((await h.set({ accountId: account.id, enabled: true })).success, true);
  assert.equal(h.state.accounts[0].eip7702Disabled, false);
  for (const row of others) assert.equal((await h.set({ accountId: row.id, enabled: false })).success, false);
});

test("batch action disables only the pinned Gridplus account and rejects that request", async () => {
  const h = await harness();
  assert.equal((await h.set({ accountId: account.id, enabled: false, bundleId: "preference-batch" })).success, true);
  assert.equal(h.state.accounts[0].eip7702Disabled, true);
  assert.equal((h.state.broadcasts[0] as { type: string }).type, "accountsUpdated");
  assert.deepEqual(h.state.rejected, ["preference-batch"]);
});

test("missing, foreign and already-claimed batches cannot mutate the setting", async () => {
  for (const pending of [null, { accountId: "other", accountType: "gridplus" }, { accountId: account.id, accountType: "privateKey" }]) {
    const h = await harness(); h.state.pending = pending;
    assert.equal((await h.set({ accountId: account.id, enabled: false, bundleId: "preference-batch" })).success, false);
    assert.equal(h.state.saves, 0);
  }
  const h = await harness();
  let release!: () => void;
  const winning = runPendingRequestResolution({ family: "batchTransaction", requestId: "preference-batch", action: "confirm",
    resolve: () => new Promise<boolean>(resolve => { release = () => resolve(true); }), conflictResult: () => false });
  await Promise.resolve();
  assert.equal((await h.set({ accountId: account.id, enabled: false, bundleId: "preference-batch" })).success, false);
  assert.equal(h.state.saves, 0);
  release(); await winning;
});

test("storage failures retain pending request and stale or locked sessions cannot save", async () => {
  const h = await harness(); h.state.failSave = true;
  assert.equal((await h.set({ accountId: account.id, enabled: false, bundleId: "preference-batch" })).success, false);
  assert.deepEqual(h.state.rejected, []);
  assert.equal(h.state.accounts[0].eip7702Disabled, undefined);
  h.state.unlocked = false;
  await assert.rejects(h.set({ accountId: account.id, enabled: true }));
  assert.equal(h.state.saves, 0);
});

test("only an empty zero-value revoke self-call bypasses the opt-out", () => {
  const self = { from: account.address, to: account.address, data: "0x", value: "0x0" };
  const auth = { address: `0x${"0".repeat(40)}` };
  assert.equal(policy.gridPlusTransactionRequires7702({ ...self, authorizationList: [auth] }), false);
  for (const tx of [{ ...self, data: "0x1234" }, { ...self, authorizationList: [{ address: account.address }] },
    { ...self, data: "0x12", authorizationList: [auth] }, { ...self, value: "1", authorizationList: [auth] },
    { ...self, to: `0x${"1".repeat(40)}`, authorizationList: [auth] }]) {
    assert.equal(policy.gridPlusTransactionRequires7702(tx), true);
  }
  assert.equal(policy.gridPlusTransactionRequires7702({ ...self, to: `0x${"1".repeat(40)}`, data: "0x1234" }), false);
});


test("capabilities re-read a stale connected Gridplus snapshot and omit support on every chain", async () => {
  const module = await load("batch/batchCapabilities", {
    "../gridplus/executionPolicy": policy,
    "../accounts/repository": { getAccountById: async () => ({ ...account, eip7702Disabled: true }) },
  }, true);
  for (const chains of [undefined, ["0x1"], ["0xaa36a7", "0x2105"]]) {
    assert.equal(Object.keys(await module.handleWalletGetCapabilities(account.address, chains, account)).length, 0);
  }
});

test("enabled GridPlus advertises default deployments locally only on intake chains", async () => {
  let probes = 0;
  const module = await load("batch/batchCapabilities", {
    "../gridplus/executionPolicy": policy,
    "../accounts/repository": { getAccountById: async () => account },
    "../hardware/accountCapabilities": {
      getAccountTypeCapabilities: () => ({ erc5792Batch: true }),
      supportsEoa7702Execution: () => true,
    },
    "../../constants/chainRegistry": { EIP7702_DISCOVERY_CHAIN_IDS: new Set([1]) },
    "../../lib/chains": {
      getStoredNetworksInfo: async () => ({}),
      getResolvedChains: () => [1, 12345].map(chainId => ({ chainId, rpcUrl: "https://rpc.example" })),
    },
    "../../utils/delegationResolution": {
      hasDefaultDelegateForChain: () => true,
      resolveActiveDelegate: async () => { probes++; return { delegate: null }; },
    },
  }, true);
  const result = await module.handleWalletGetCapabilities(account.address, undefined, account);
  assert.deepEqual(Object.keys(result), ["0x1"]);
  assert.equal(result["0x1"].atomic.status, "supported");
  assert.equal(probes, 0);
});

test("injected and WalletConnect sendCalls fail before queueing or device work when disabled", async () => {
  const results: any[] = [];
  const module = await load("batch/batchRequestIntake", {
    "../gridplus/executionPolicy": policy,
    "../accounts/repository": { getAccountById: async () => ({ ...account, eip7702Disabled: true }) },
    "../provider/batchValidation": { validateWalletSendCallsPayload: () => ({ valid: true }) },
    "../transactions/runtime": { writeResultToStorage: async (...args: unknown[]) => { results.push(args); } },
    "../erc5792Types": { ERC5792_ERRORS: { ATOMIC_NOT_SUPPORTED: 5700 } },
  }, true);
  for (const chainId of ["0x1", "0xaa36a7", "0x2105"]) {
    for (const wc of [undefined, { topic: "test-session", requestId: 1 }]) {
      await module.handleWalletSendCalls({ version: "2.0.0", chainId, from: account.address, calls: [{ to: account.address }] },
        "disabled-batch", "https://example.test", null, undefined, undefined, undefined, undefined, account, wc);
      const [key, result] = results.at(-1);
      assert.equal(key, "batchTxAck:disabled-batch");
      assert.equal(result.success, false);
      assert.equal(result.error, policy.GRIDPLUS_7702_DISABLED_ERROR);
      assert.equal(result.code, 5700);
    }
  }
  assert.equal(results.length, 6);
});


test("new approvals cannot slip through a pending preference write, even with stale storage", () => {
  const before = policy.captureGridPlus7702Guard("pending-write");
  const finish = policy.beginGridPlus7702PreferenceChange("pending-write");
  const during = policy.captureGridPlus7702Guard("pending-write");
  assert.throws(before, /setting changed/);
  assert.throws(during, /setting changed/);
  finish();
  assert.throws(during, /setting changed/);
  assert.doesNotThrow(policy.captureGridPlus7702Guard("pending-write"));
});
