import * as errors from "../../src/chrome/gridplus/errors";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { createGridPlusOperationRunner } from "../../src/chrome/gridplus/operation";
import * as codecs from "../../src/chrome/gridplus/codecs";
import * as derivation from "../../src/chrome/gridplus/derivation";

async function harness() {
  const account = { type: "gridplus", id: "account", deviceId: "pairing", hdPath: "m/44'/60'/0'/0/1",
    address: "0x" + "ab".repeat(20), walletUid: "cd".repeat(32) };
  const state = { failure: undefined as Error | undefined, master: true, epoch: "1", generation: "1", connected: false, calls: 0,
    current: { ...account }, uid: account.walletUid, address: account.address };
  const gridPlusRecoveries = new Map();
  const client = {
    connect: async (device: string) => { assert.equal(device, "SD0001"); return state.connected; },
    pair: async (code: string) => { state.calls++; if (state.failure) throw state.failure; assert.equal(code, "12345678"); },
    fetchActiveWallet: async () => {},
    getWalletUid: () => state.uid,
    getAddresses: async ({ startPath, n }: { startPath: number[]; n: number }) => {
      assert.deepEqual(startPath, derivation.gridPlusPathIndices(account.hdPath));
      assert.equal(n, 1);
      return [state.address];
    },
  };
  const mocks: Record<string, unknown> = {
    "../accounts/repository": { getAccountById: async () => ({ ...state.current }) },
    "../sessionCache": { getCachedVaultKey: () => ({}), getPasswordType: () => state.master ? "master" : "agent" },
    "../authTransition": { getAuthCeremonyEpoch: () => state.epoch },
    "../masterAuthorization": { assertCurrentMasterAuthorization: (epoch: string) => { assert.ok(state.master); assert.equal(epoch, state.epoch); } },
    "./codecs": codecs, "./derivation": derivation, "./operation": { gridPlusOperations: createGridPlusOperationRunner() },
    "./repository": {
      readGridPlusCredential: async () => ({ credential: { generation: "1", deviceId: "SD0001",
        relayUrl: "http://localhost:8080", privateKey: "test-key" } }),
      assertGridPlusCredentialCurrent: async (id: string, generation: string) => {
        assert.equal(id, account.deviceId); assert.equal(generation, state.generation);
      },
    },
    "./transientState": { gridPlusRecoveries },
    "./errors": errors,
    "./sdk": { gridPlusSdk: { create: (key: string, url: string) => {
      assert.equal(key, "test-key"); assert.equal(url, "http://localhost:8080"); return client;
    } } },
  };
  const source = await readFile(new URL("../../src/chrome/gridplus/reconnect.ts", import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {} as any;
  runInNewContext(`(function(require,exports) { ${code}\n})`, { setTimeout: () => {} })((name: string) => {
    assert.ok(mocks[name], "unexpected dependency " + name); return mocks[name];
  }, exports);
  const run = (step: string, owner = "document", extra = {}) => exports.reconnectGridPlus({
    step, accountId: account.id, opId: "operation", code: "12345678", relayUrl: "https://ignored.example", deviceId: "BADBAD", ...extra,
  }, owner);
  return { run, state, gridPlusRecoveries };
}

test("reconnect uses the saved relay, verifies the address and consumes the ticket without writes or signing", async () => {
  const { run, state, gridPlusRecoveries } = await harness();
  assert.equal((await run("connect")).needsCode, true);
  assert.equal((await run("pair", "other")).success, false);
  assert.equal((await run("pair", "document", { accountId: "other" })).success, false);
  assert.equal((await run("pair", "document", { opId: "other" })).success, false);
  assert.equal(state.calls, 0);
  assert.equal((await run("pair")).reconnected, true);
  assert.equal(gridPlusRecoveries.size, 0);
  assert.equal((await run("pair")).success, false);
  state.connected = true;
  assert.equal((await run("connect")).reconnected, true);
  assert.equal(state.calls, 1);
});

test("agent, cancellation, expiry, replacement and lock cannot authorize device pairing", async () => {
  for (const change of ["cancel", "expired", "agent", "epoch", "generation", "account"]) {
    const { run, state, gridPlusRecoveries } = await harness();
    state.master = false;
    assert.equal((await run("connect")).success, false);
    state.master = true;
    await run("connect");
    if (change === "cancel") await run("cancel");
    if (change === "expired") gridPlusRecoveries.get("document").expiresAt = 0;
    if (change === "agent") state.master = false;
    if (change === "epoch") state.epoch = "2";
    if (change === "generation") state.generation = "2";
    if (change === "account") state.current.deviceId = "another";
    assert.equal((await run("pair")).success, false);
    assert.equal(state.calls, 0);
  }
});

test("wrong pairing code, SafeCard or derived address cannot report success", async () => {
  for (const change of ["uid", "address", "code"]) {
    const { run, state } = await harness();
    await run("connect");
    if (change === "uid") state.uid = "ef".repeat(32);
    if (change === "address") state.address = "0x" + "ff".repeat(20);
    const result = await run("pair", "document", change === "code" ? { code: "87654321" } : {});
    assert.equal(result.success, false);
    assert.equal(result.reconnected, undefined);
  }
});

test("reconnect reports a rejected code once, sanitizes unknown errors and consumes the ticket", async () => {
  for (const known of [true, false]) {
    const { run, state, gridPlusRecoveries } = await harness();
    await run("connect");
    state.failure = known ? new errors.GridPlusDeviceError("pairingFailed") : new Error("relay-secret");
    const result = await run("pair");
    assert.equal(result.success, false);
    assert.match(result.error, known ? /Check the code/ : /reconnect to get a new code/);
    assert.doesNotMatch(result.error, /relay-secret/);
    assert.equal(gridPlusRecoveries.size, 0);
    await run("pair");
    assert.equal(state.calls, 1);
  }
});
