import * as errors from "../../src/chrome/gridplus/errors";
import * as recovery from "../../src/lib/gridPlusRecovery";
import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { decodeGridPlusAccount, gridPlusWalletUid } from "../../src/chrome/gridplus/codecs";
import * as executionPolicy from "../../src/chrome/gridplus/executionPolicy";
import { createGridPlusOperationRunner } from "../../src/chrome/gridplus/operation";

const account = { id: "account-1", type: "gridplus", deviceId: "pairing-1", walletUid: "ab".repeat(32),
  hdPath: "m/44'/60'/0'/0/0", hdIndex: 0, address: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266", createdAt: 1 };

async function harness() {
  const state = { relayUrl: undefined as string | undefined, enabled: true, unlocked: true, generation: "generation-1", current: { ...account, eip7702Disabled: false }, uid: account.walletUid, connected: true, calls: 0 };
  const sdk = { connect: async () => { state.calls++; return state.connected; }, getWalletUid: () => state.uid,
    getFwVersion: () => ({ major: 0, minor: 18, fix: 0 }), timeout: 0 };
  const mocks: Record<string, object> = {
    "../../lib/gridPlusRecovery": recovery,
    "../../app/buildFeatures": { get GRIDPLUS_BUILD_ENABLED() { return state.enabled; } },
    "../authHandlers": { handleUnlockWallet: async () => ({ success: state.unlocked }) },
    "../accountStorage": { getAccountById: async () => state.current },
    "../sessionCache": { getCachedVaultKey: () => state.unlocked ? {} : null, resolvePasswordType: async () => state.unlocked ? "master" : null },
    "./executionPolicy": executionPolicy,
    "./codecs": { decodeGridPlusAccount, gridPlusWalletUid },
    "./operation": { gridPlusOperations: createGridPlusOperationRunner() },
    "./repository": { gridPlusSigningEpoch: () => { if (!state.unlocked) throw new Error("locked"); return "epoch"; },
      readGridPlusPairings: async () => ({ [account.deviceId]: { generation: state.generation } }),
      readGridPlusCredential: async () => ({ credential: { relayUrl: "http://localhost:8080", privateKey: "01".repeat(32), deviceId: "SD0001", generation: "generation-1" } }),
      assertGridPlusCredentialCurrent: async (id: string, generation: string, epoch: string) => { if (!state.unlocked || id !== account.deviceId || epoch !== "epoch" || state.generation !== generation) throw new Error("revoked"); } },
    "./errors": errors,
    "./sdk": { gridPlusSdk: { create: (_key: string, relayUrl?: string) => { state.relayUrl = relayUrl; return sdk; } } },
  };
  const text = await readFile(new URL("../../src/chrome/gridplus/client.ts", import.meta.url), "utf8");
  const code = ts.transpileModule(text, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} as any };
  runInNewContext(`(function(require,module,exports) { ${code}\n})`)((name: string) => {
    assert.ok(mocks[name], `unexpected authority dependency ${name}`); return mocks[name];
  }, module, module.exports);
  return { state, capturePairing: module.exports.captureGridPlusPairingGuard, run: (work: (client: unknown, guard: () => Promise<void>, beginEffect: () => void) => Promise<unknown>, requires7702 = false) => module.exports.withGridPlusClient({ opId: "operation-1", account, requires7702 }, work) };
}

test("disabled/locked/unpaired/wrong-wallet GridPlus clients never reach signing", async () => {
  for (const mutate of [
    (s: any) => { s.enabled = false; }, (s: any) => { s.unlocked = false; },
    (s: any) => { s.connected = false; }, (s: any) => { s.uid = "cd".repeat(32); },
  ]) {
    const h = await harness(); mutate(h.state); let signed = false;
    await assert.rejects(h.run(async () => { signed = true; }));
    assert.equal(signed, false);
  }
});

test("account and credential changes during device approval suppress release", async () => {
  for (const mutate of [
    (s: any) => { s.current.walletUid = "cd".repeat(32); },
    (s: any) => { s.current.hdPath = "m/44'/60'/0'/0/1"; },
    (s: any) => { s.current.address = "0x0000000000000000000000000000000000000001"; },
    (s: any) => { s.generation = "generation-2"; },
    (s: any) => { s.unlocked = false; },
  ]) {
    const h = await harness();
    await assert.rejects(h.run(async () => { mutate(h.state); return "signature"; }));
  }
  const h = await harness(); assert.equal(await h.run(async () => "verified"), "verified");
});


test("7702 opt-out blocks delegated signing but preserves ordinary signing and revocation", async () => {
  const h = await harness();
  h.state.current.eip7702Disabled = true;
  let signed = false;
  await assert.rejects(h.run(async () => { signed = true; }, true), /disabled/);
  assert.equal(signed, false);
  assert.equal(await h.run(async () => "ordinary-or-revoke", false), "ordinary-or-revoke");
});

test("disable during device approval suppresses release, including disable followed by re-enable", async () => {
  for (const reenable of [false, true]) {
    const h = await harness();
    await assert.rejects(h.run(async () => {
      h.state.current.eip7702Disabled = true;
      executionPolicy.invalidateGridPlus7702Execution(account.id);
      if (reenable) h.state.current.eip7702Disabled = false;
      return "must-not-release";
    }, true), /setting changed|disabled/);
  }
});

test("last synchronous broadcast boundary rejects a preference change after its async guard", async () => {
  const h = await harness();
  let broadcast = false;
  await assert.rejects(h.run(async (_device, guard, beginEffect) => {
    await guard();
    executionPolicy.invalidateGridPlus7702Execution(account.id);
    beginEffect();
    broadcast = true;
  }, true), /setting changed/);
  assert.equal(broadcast, false);
});

test("signing reconnects using the encrypted pairing relay", async () => {
  const h = await harness();
  await h.run(async () => "verified");
  assert.equal(h.state.relayUrl, "http://localhost:8080");
});

test("only an unpaired connection offers recovery, not a different SafeCard", async () => {
  const { state, run } = await harness();
  const unexpected = async () => assert.fail("unexpected signing");
  state.connected = false;
  await assert.rejects(run(unexpected), { message: recovery.GRIDPLUS_DISCONNECTED });
  state.connected = true;
  state.uid = "cd".repeat(32);
  await assert.rejects(run(unexpected), /original SafeCard/);
});

test("force inclusion pins the same pairing across prompts and permits a fresh retry", async () => {
  const { state, capturePairing } = await harness();
  await assert.rejects(capturePairing("missing"));
  const check = await capturePairing(account.deviceId);
  await check();
  state.generation = "generation-2";
  await assert.rejects(check(), /revoked/);
  const retry = await capturePairing(account.deviceId);
  await retry();
  state.unlocked = false;
  await assert.rejects(retry(), /revoked/);
});
