import { providerBudgets } from "../helpers/moduleBudgets";
import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import { CHROME_ROOT, source } from "../helpers/chromeSource";
import test from "node:test";

test("provider policy has no legacy root implementations", async () => {
  const entries = await readdir(CHROME_ROOT, { withFileTypes: true });
  const legacyNames = new Set([
    "externalProviderValidation.ts",
    "providerChainBoundary.ts",
    "providerErrors.ts",
    "providerRequestLimits.ts",
  ]);
  assert.deepEqual(
    entries
      .filter((entry) => entry.isFile() && legacyNames.has(entry.name))
      .map((entry) => entry.name),
    [],
  );

  assert.match(
    await source("background/messagePipeline.ts"),
    /from "\.\.\/provider\/messageValidation"/,
  );
  assert.match(
    await source("inject.ts"),
    /from "\.\/provider\/contentBridge\/bootstrap"/,
  );
  assert.match(
    await source("impersonator.ts"),
    /from "\.\/provider\/inpage\/bootstrap"/,
  );
  assert.match(
    await source("batch/batchRequestIntake.ts"),
    /from "\.\.\/provider\/batchValidation"/,
  );
});

test("provider policy modules remain independently audit-sized", async () => {
  const budgets: Record<string, number> = {
    ...providerBudgets,
  };
  for (const [path, maximum] of Object.entries(budgets)) {
    const moduleSource = await source(path);
    assert.ok(
      moduleSource.split("\n").length <= maximum,
      `${path} exceeds its ${maximum}-line audit budget`,
    );
  }
});

test("provider dependency direction is explicit", async () => {
  const messageValidation = await source("provider/messageValidation.ts");
  for (const dependency of [
    "batchValidation",
    "chainBoundary",
    "limits",
    "metadataValidation",
    "signatureValidation",
    "transactionValidation",
  ]) {
    assert.match(messageValidation, new RegExp(`from "\\./${dependency}"`));
  }

  const walletConnect = await source("walletConnect/requestValidation.ts");
  assert.match(walletConnect, /provider\/transactionValidation/);
  assert.match(walletConnect, /provider\/signatureValidation/);
  assert.match(walletConnect, /provider\/batchValidation/);
  assert.doesNotMatch(walletConnect, /messageValidation/);

  const contentBootstrap = await source("provider/contentBridge/bootstrap.ts");
  assert.match(contentBootstrap, /startGatewayMetadataCapture\(\)/);
  assert.match(contentBootstrap, /installRuntimeToPageForwarding\(\)/);
  assert.match(contentBootstrap, /installPageToRuntimeBridge\(\)/);
  assert.match(contentBootstrap, /initializeInpageProvider\(\)/);

  const inpageBootstrap = await source("provider/inpage/bootstrap.ts");
  assert.match(inpageBootstrap, /installDappRpcDiscovery\(\)/);
  assert.match(inpageBootstrap, /installProviderAnnouncementListener\(\)/);
  assert.match(inpageBootstrap, /installContentResultRouter\(\)/);
});
