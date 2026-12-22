import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import ts from "typescript";

async function harness(failure?: string) {
  const setups = new Map<string, any>(); const documents = new Set(["document-1"]);
  const secret = "01".repeat(32);
  setups.set("pairing-1", { onboarding: true, owner: "document-1", walletUid: "ab".repeat(32), expiresAt: Date.now() + 60_000, credential: { pairingId: "pairing-1", privateKey: secret } });
  const calls: string[] = []; let epoch = "before-password";
  const mocks: Record<string, object> = {
    "../authTransition": { getAuthCeremonyEpoch: () => epoch, runSerializedAuthTransition: async (work: () => unknown) => work() },
    "../onboardingInitialization": {
      beginOnboardingInitialization: async (id: string, retire: () => Promise<void>, invalidate: () => void) => { calls.push("begin"); await retire(); invalidate(); setups.clear(); return { success: true, initializationId: id }; },
      initializeOnboardingCredential: async () => { calls.push("credential"); setups.clear(); epoch = "after-password"; if (failure === "close") documents.clear(); return { success: failure !== "credential", passwordType: "master" }; },
      completeOnboardingInitialization: async () => { calls.push("complete"); return { success: true }; },
      rollbackOnboardingInitialization: async () => { calls.push("rollback"); return { success: true }; },
    },
    "../onboarding/state": { isOnboardingInitializationOwner: async () => failure !== "marker" },
    "../../constants/securityPolicy": { newPasswordPolicyError: (password: string) => password.length < 12 ? "weak" : null },
    "./setupAuthorization": { getGridPlusSetup: async (id: string, owner: string) => { const value = setups.get(id); if (!value || value.owner !== owner) throw new Error("expired"); return value; } },
    "./transientState": { gridPlusSetups: setups, gridPlusOnboardingDocuments: documents },
    "./accountHandlers": { importGridPlusAccounts: async () => { calls.push("import"); const setup = setups.get("pairing-1"); assert.equal(setup.onboarding, false); assert.equal(setup.epoch, "after-password"); assert.equal(setup.credential.privateKey, secret); if (failure === "import") throw new Error("device changed"); setups.delete("pairing-1"); return [{ id: "account-1", type: "gridplus", address: "0xpublic" }]; } },
    "./codecs": { gridPlusId: (id: string) => id },
  };
  const source = await readFile(new URL("../../src/chrome/gridplus/onboarding.ts", import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} as any };
  runInNewContext(`(function(require,module,exports){${code}\n})`)((name: string) => { assert.ok(mocks[name], name); return mocks[name]; }, module, module.exports);
  const run = (owner = "document-1", password = "walletchan-test-password") => module.exports.completeGridPlusOnboarding({ deviceId: "pairing-1", initializationId: "initialization-1", password }, owner, { retireIdentity: async () => { calls.push("retire-identity"); }, invalidateCaches: () => { calls.push("invalidate-caches"); } });
  return { calls, setups, run, secret };
}

test("onboarding consumes its ticket once, initializes the normal vault and returns public accounts only", async () => {
  const h = await harness();
  const result = await h.run();
  assert.deepEqual(h.calls, ["begin", "retire-identity", "invalidate-caches", "credential", "import", "complete"]);
  assert.equal(JSON.stringify(result).includes(h.secret), false);
  assert.equal(h.setups.size, 0);
  await assert.rejects(h.run(), /expired/);
  assert.equal(h.calls.filter((call) => call === "credential").length, 1);
});

test("weak passwords and foreign documents cannot consume a pairing or create credentials", async () => {
  const h = await harness();
  await assert.rejects(h.run("document-1", "weak"));
  await assert.rejects(h.run("other-document"));
  assert.deepEqual(h.calls, []); assert.equal(h.setups.size, 1);
});

test("credential failure, closed documents, marker replacement and device mismatch roll back partial onboarding", async () => {
  for (const failure of ["credential", "close", "marker", "import"]) {
    const h = await harness(failure);
    await assert.rejects(h.run());
    assert.equal(h.calls.includes("complete"), false);
    assert.equal(h.calls.at(-1), "rollback"); assert.equal(h.setups.size, 0);
  }
});
