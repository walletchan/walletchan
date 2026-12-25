import assert from "node:assert/strict";
import test from "node:test";
import { submitOnboardingAccount } from "../../src/pages/onboarding/onboardingSubmission";
import { installAccountTransport } from "./privateChannelFixture";

const account = { type: "walletConnect", id: "first", address: "0x" + "12".repeat(20) };

function setup(outcome: "success" | "expired" | "agent" | "missing") {
  const calls: string[] = [];
  const writes: unknown[] = [];
  Object.defineProperty(globalThis, "chrome", { configurable: true, value: {
    runtime: { sendMessage: async (message: any) => {
      calls.push(message.type);
      switch (message.type) {
        case "walletConnectAccount":
          assert.equal(message.action, "save");
          assert.equal(message.initializationId, "owner");
          assert.equal(message.id, "pair");
          assert.deepEqual(message.addresses, [account.address]);
          if (outcome === "expired") return { success: false, error: "Session expired" };
          return { success: true, account: outcome === "missing" ? undefined : account };
        case "initializeOnboardingCredential":
          assert.equal(message.credential, "pk-only-mode");
          return { success: true, passwordType: outcome === "agent" ? "agent" : "master" };
        case "setActiveAccount": assert.equal(message.accountId, account.id); break;
        case "rollbackOnboardingInitialization": assert.equal(message.initializationId, "owner"); break;
      }
      return { success: true };
    } },
    storage: { sync: { set: async (data: unknown) => writes.push(data), get: async () => ({ isArcBrowser: true }) } },
  } });
  installAccountTransport();
  const submit = () => submitOnboardingAccount({
    accountType: "walletConnect", initializationOwnerId: "owner", password: "a long password",
    apiKey: "", walletAddress: "", bankrDisplayName: "", privateKey: "", privateKeyDisplayName: "",
    viewOnlyAddress: "", viewOnlyDisplayName: "", mnemonic: "", seedIndices: [], seedGroupName: "",
    seedAccountDisplayName: "", ledgerSelection: null, trezorSelection: null, resolveAddress: async () => null,
    walletSelection: { id: "pair", addresses: [account.address] },
  });
  return { submit, calls, writes };
}

test("WalletConnect saves the existing pairing after master setup and selects the saved account before completion", async () => {
  const h = setup("success");
  await h.submit();
  assert.deepEqual(h.calls.slice(0, 4), ["initializeOnboardingCredential",
    "walletConnectAccount", "setActiveAccount", "completeOnboardingInitialization"]);
  assert.deepEqual(h.writes, [{ address: account.address, displayAddress: account.address, chainName: "Base" }]);
});

for (const outcome of ["expired", "agent", "missing"] as const) {
  test(`WalletConnect onboarding rolls back on ${outcome}`, async () => {
    const h = setup(outcome);
    await assert.rejects(h.submit);
    assert.equal(h.calls.includes("walletConnectAccount"), outcome !== "agent");
    assert.equal(h.calls.at(-1), "rollbackOnboardingInitialization");
    assert.deepEqual(h.writes, []);
  });
}
