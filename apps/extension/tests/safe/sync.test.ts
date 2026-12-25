import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import * as proposalStatus from "../../src/chrome/safe/proposalStatus";

const source = await readFile(new URL("../../src/chrome/safe/sync.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const address = `0x${"a".repeat(40)}`;
const day = 24 * 60 * 60_000;
const now = 2 * day;
const key = `8453:${address}`;
const flush = () => new Promise(resolve => setImmediate(resolve));

function harness() {
  const live = { chainId: 8453, nonce: "4", configEpoch: "epoch", transactionService: "supported" };
  const safe = { accountId: "safe", address, chains: { 8453: live } };
  const state = {
    stored: { safeSyncState: { version: 1, lastSuccessfulSync: { [key]: now }, notificationMarkers: { old: 1 } } },
    proposals: [] as object[], remote: [] as object[], offline: false,
    discovery: 0, verified: 0, imported: 0, validated: 0, recovered: 0,
    alarm: { periodInMinutes: 2 } as { periodInMinutes: number } | undefined,
    created: 0, listener: (() => {}) as (alarm: { name: string }) => void,
  };
  const chrome = {
    storage: { local: { get: async () => state.stored, set: async (next: typeof state.stored) => { state.stored = next; } } },
    alarms: {
      get: async () => state.alarm,
      create: async (_name: string, options: { periodInMinutes: number }) => { state.created++; state.alarm = options; },
      onAlarm: { addListener: (listener: typeof state.listener) => { state.listener = listener; } },
    },
  };
  const dependencies = {
    ...proposalStatus,
    getSafeAccountRecords: async () => [safe],
    getAccounts: async () => [],
    getSafeProposals: async () => state.proposals,
    fetchSafePendingTransactions: async () => {
      state.discovery++;
      if (state.offline) throw Error("service unavailable");
      return { results: state.remote };
    },
    verifySafeOnchainState: async () => { state.verified++; return live; },
    withDerivedSafeCapability: () => live,
    importVerifiedSafeAccount: async () => { state.imported++; },
    reconcileSafeProposalNonceQueue: async () => {},
    withStorageLock: async (_key: string, work: () => Promise<void>) => work(),
    validateServiceTransaction: async () => { state.validated++; throw Error("end of fixture"); },
    recoverInterruptedSafeProposalEffects: async () => {},
    replayCancelledSafeProposalRoutes: async () => {},
    reconcilePendingSafeExecutions: async () => { state.recovered++; },
  };
  const worker = () => {
    const exports = {} as typeof import("../../src/chrome/safe/sync");
    new Function("require", "exports", "chrome", "Date", compiled)(
      () => dependencies, exports, chrome, { now: () => now },
    );
    return exports;
  };
  return { state, worker };
}

test("idle discovery never extends verification freshness, including after worker restart", async () => {
  const { worker, state } = harness();
  state.stored.safeSyncState.lastSuccessfulSync[key] = now - day + 1;
  state.remote = [{ nonce: 3 }];
  await worker().syncSafeAccounts();
  assert.equal(state.discovery, 1);
  assert.equal(state.verified, 0);
  assert.equal(state.imported, 0);
  assert.equal(state.stored.safeSyncState.lastSuccessfulSync[key], now - day + 1);
  state.stored.safeSyncState.lastSuccessfulSync[key]--;
  state.offline = true;
  await worker().syncSafeAccounts();
  assert.equal(state.verified, 1);
  assert.equal(state.imported, 1);
  assert.equal(state.stored.safeSyncState.lastSuccessfulSync[key], now);
  assert.deepEqual(state.stored.safeSyncState.notificationMarkers, { old: 1 });
  await worker().syncSafeAccounts();
  assert.equal(state.verified, 1);
});

test("opening a Safe uses a two-minute threshold even during a full sync", async () => {
  const { worker, state } = harness();
  const sync = worker();
  state.stored.safeSyncState.lastSuccessfulSync[key] = now - 120_000;
  await Promise.all([sync.syncSafeAccounts(), sync.syncSafeAccount("safe")]);
  assert.equal(state.verified, 1);
  await sync.syncSafeAccount("safe");
  assert.equal(state.verified, 1);
});

test("remote requests and local live proposals require verification only on their own chain", async () => {
  const { worker, state } = harness();
  const sync = worker();
  state.proposals = [
    { safeAccountId: "safe", chainId: 1, state: "draft" },
    { safeAccountId: "other", chainId: 8453, state: "draft" },
    { safeAccountId: "safe", chainId: 8453, state: "executed" },
  ];
  await sync.syncSafeAccounts();
  assert.equal(state.verified, 0);
  state.remote = [{ nonce: 4 }];
  await sync.syncSafeAccounts();
  assert.equal(state.verified, 1);
  assert.equal(state.validated, 1);
  state.offline = true;
  state.proposals.push({ safeAccountId: "safe", chainId: 8453, state: "awaitingApprovals" });
  await sync.syncSafeAccounts();
  assert.equal(state.verified, 2);
});

test("worker wake preserves discovery alarm and still recovers submitted executions", async () => {
  const { worker, state } = harness();
  worker().startSafeSync();
  await flush();
  assert.equal(state.created, 0);
  assert.equal(state.discovery, 0);
  assert.equal(state.recovered, 1);
  state.listener({ name: "walletchan-safe-sync" });
  await flush();
  assert.equal(state.discovery, 1);
  state.alarm = undefined;
  worker().startSafeSync();
  await flush();
  assert.equal(state.created, 1);
  assert.deepEqual(state.alarm, { periodInMinutes: 2 });
  assert.equal(state.discovery, 2);
  assert.equal(state.verified, 0);
});
