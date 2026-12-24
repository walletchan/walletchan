import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import type { ContextModule } from "@ledgerhq/context-module";
import type { DeviceManagementKit } from "@ledgerhq/device-management-kit";

// Ledger's Node entry points require CommonJS resolution under tsx.
const require = createRequire(import.meta.url);
const { BlindSigningMethod, ClearSignContextType } = require("@ledgerhq/context-module") as typeof import("@ledgerhq/context-module");
const { noopLoggerFactory } = require("@ledgerhq/device-management-kit") as typeof import("@ledgerhq/device-management-kit");
const { SignerEthBuilder } = require("@ledgerhq/device-signer-kit-ethereum") as typeof import("@ledgerhq/device-signer-kit-ethereum");
const { buildLedgerSigner } = require("../../src/offscreen/ledgerSignerFactory") as typeof import("../../src/offscreen/ledgerSignerFactory");

test("the Ledger signer keeps clear signing but sends no signing reports", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 204 }));
  const withContext = t.mock.method(SignerEthBuilder.prototype, "withContextModule");
  const dmk = { getLoggerFactory: () => noopLoggerFactory } as DeviceManagementKit;
  buildLedgerSigner(dmk, "test-session");
  const context: ContextModule = withContext.mock.calls[0].arguments[0];
  // Newer SDKs add a separate reporter that bypasses setBlindSigningReporter.
  assert.equal("signReport" in context, false, "Review and disable Ledger's v2 reporter before upgrading");
  for (const signingMethod of [BlindSigningMethod.ETH_SIGN_TRANSACTION, BlindSigningMethod.ETH_SIGN_TYPED_DATA]) {
    for (const isBlindSign of [false, true]) {
      await context.report({
        signatureId: "test", signingMethod, isBlindSign, chainId: 1,
        targetAddress: null, blindSignReason: null, modelId: "nanoX",
        signerAppVersion: "test", deviceVersion: null, ethContext: null,
      });
    }
  }
  assert.equal(fetch.mock.callCount(), 0);

  // A trusted-name lookup should still use the SDK's normal metadata loader.
  const to = "0x1111111111111111111111111111111111111111";
  await context.getContexts(
    { chainId: 1, to, deviceModelId: "nanoX" },
    [ClearSignContextType.ETHEREUM_TRUSTED_NAME],
  );
  assert.equal(fetch.mock.callCount(), 1);
  assert.ok(String(fetch.mock.calls[0].arguments[0]).includes(`/reverse/${to}`));
});
