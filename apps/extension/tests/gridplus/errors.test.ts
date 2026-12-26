import assert from "node:assert/strict";
import { loadModule } from "./loadModule";
import test from "node:test";
import * as errors from "../../src/chrome/gridplus/errors";
import { GRIDPLUS_DISCONNECTED } from "../../src/lib/gridPlusRecovery";

function load(path: string, imports: Record<string, unknown>) {
  return loadModule(`../../src/chrome/${path}.ts`, (name: string) => {
    assert.ok(Object.hasOwn(imports, name), "unexpected dependency " + name);
    return imports[name];
  }, { URL });
}

test("the signing proxy accepts only known codes and never substitutes reconnect", async () => {
  let code: unknown;
  const { gridPlusSdk } = await load("gridplus/sdk", {
    "./errors": errors,
    "./offscreenTransport": { sendGridPlusOffscreen: async () => ({ ok: false, code, error: GRIDPLUS_DISCONNECTED }) },
  });
  const client = gridPlusSdk.create("test-key");
  for (const [value, expected] of [
    ["declined", /Rejected on your Lattice1/], ["locked", /Unlock your Lattice1/],
    ["busy", /another request/], ["offline", /online/], ["timeout", /timed out/],
    ["wrongWallet", /original SafeCard/], ["pairingFailed", /Check the code/], ["pairingDisabled", /Enable pairing/],
    ["__proto__", /request failed/], ["constructor", /request failed/], [GRIDPLUS_DISCONNECTED, /request failed/],
    [139, /request failed/], [null, /request failed/], [{ code: "locked" }, /request failed/],
  ] as const) {
    code = value;
    await assert.rejects(client.sign({}), (error: Error) => {
      assert.match(error.message, expected);
      assert.notEqual(error.message, GRIDPLUS_DISCONNECTED);
      return true;
    });
  }
  assert.deepEqual(errors.gridPlusFailure(new Error("Device Locked")), { ok: false });
  assert.deepEqual(errors.gridPlusFailure({ name: "LatticeResponseError", responseCode: 139 }), { ok: false });
});

test("only a boolean connect result can establish pairing status", async () => {
  let payload: unknown;
  const { gridPlusSdk } = await load("gridplus/sdk", {
    "./errors": errors,
    "./offscreenTransport": { sendGridPlusOffscreen: async () => ({ ok: true, stateData: "{}", payload }) },
  });
  const client = gridPlusSdk.create("test-key");
  for (payload of [undefined, null, 0, "false"]) await assert.rejects(client.connect("SD0001"), /request failed/);
  for (payload of [true, false]) assert.equal(await client.connect("SD0001"), payload);
});

test("setup router preserves only allowlisted device messages", async () => {
  let failure: Error;
  const fail = async () => { throw failure; };
  const { routeGridPlusMessage } = await load("background/gridplusRouter", {
    "../gridplus/errors": errors, "../gridplus/onboarding": {},
    "../gridplus/accountHandlers": { pairGridPlusSetup: fail, beginGridPlusOnboardingSetup: fail },
    "../../app/buildFeatures": { GRIDPLUS_BUILD_ENABLED: true },
    "../trustedWalletUiSender": { isTrustedWalletUiSender: () => true },
  });
  for (const type of ["gridPlusPair", "gridPlusOnboardingBegin"]) {
    const run = () => new Promise<any>(resolve => routeGridPlusMessage({ type },
      { documentId: "owner", url: "chrome-extension://test/onboarding.html" }, resolve));
    failure = new errors.GridPlusDeviceError("pairingDisabled");
    failure.message = "relay-secret";
    assert.equal((await run()).error, "Enable pairing on your Lattice1 and try again.");
    failure = Object.assign(new Error("relay-secret"), { code: "locked" });
    const result = await run();
    assert.equal(result.success, false);
    assert.match(result.error, /operation failed or expired/);
    assert.doesNotMatch(result.error, /relay-secret/);
  }
});
