import { assertSubmissionOrder, readSponsoredModule } from "./submissionAssertions";
import { BASE_RECONCILIATION_RPCS } from "../../src/constants/externalUrls";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";

const removedRootFiles = new Set([
  "sponsoredTransferHandlers.ts",
  "sponsoredTransferIntentStorage.ts",
  "sponsoredTransferReconciliation.ts",
  "sponsoredTransferResponse.ts",
  "sponsoredTransferValidation.ts",
]);



test("sponsored transfer implementations have one audit folder and no root family", async () => {
  const rootEntries = await readdir(
    new URL("../../src/chrome/", import.meta.url),
    { withFileTypes: true },
  );
  assert.deepEqual(
    rootEntries
      .filter((entry) => entry.isFile() && removedRootFiles.has(entry.name))
      .map((entry) => entry.name),
    [],
  );

  const domainEntries = await readdir(
    new URL("../../src/chrome/sponsoredTransfers/", import.meta.url),
    { withFileTypes: true },
  );
  for (const entry of domainEntries.filter(
    (candidate) => candidate.isFile() && candidate.name.endsWith(".ts"),
  )) {
    const source = await readSponsoredModule(entry.name);
    assert.ok(
      source.split(/\r?\n/).length <= 400,
      `${entry.name} exceeds the sponsored-transfer audit ceiling`,
    );
  }
});

test("sponsored intent storage retains the encrypted V1 recovery contract", async () => {
  const storage = await readSponsoredModule("intentStorage.ts");
  assert.match(
    storage,
    /SPONSORED_TRANSFER_INTENTS_KEY = "sponsoredTransferIntents"/,
  );
  assert.match(storage, /version: 1/);
  assert.match(storage, /encryptedPayload: EncryptedData/);
  assert.match(storage, /const MAX_INTENTS = 20/);
  assert.match(storage, /state:[\s\S]*"prepared"[\s\S]*"submitting"[\s\S]*"ambiguous"[\s\S]*"submitted"[\s\S]*"consumed"/);
  assert.doesNotMatch(
    storage.slice(
      storage.indexOf("export interface SponsoredTransferIntentRecord"),
      storage.indexOf("export function parseSponsoredTransferRelayPayload"),
    ),
    /\bnonce:|\bsignature:/,
  );
});

test("authorization persistence precedes the sole relayer effect", assertSubmissionOrder);

test("ambiguous responses and finalized reconciliation stay fail-closed", async () => {
  const [submission, reconciliation, recovery] = await Promise.all([
    readSponsoredModule("submission.ts"),
    readSponsoredModule("reconciliation.ts"),
    readSponsoredModule("recovery.ts"),
  ]);
  assert.match(
    submission,
    /catch \(error\)[\s\S]*state: "ambiguous"[\s\S]*broadcastUncertain: true[\s\S]*outcomeUncertain: true/,
  );
  assert.match(reconciliation, /import \{ BASE_RECONCILIATION_RPCS \} from "@\/constants\/externalUrls"/);
  assert.deepEqual(BASE_RECONCILIATION_RPCS, [
    "https://mainnet.base.org",
    "https://base.drpc.org",
  ]);
  assert.match(reconciliation, /\["finalized", false\]/);
  assert.match(reconciliation, /observations\.length !== BASE_RECONCILIATION_RPCS\.length/);
  assert.match(
    recovery,
    /status === "consumed"[\s\S]*state: "consumed"[\s\S]*status === "expired-unused"[\s\S]*removeSponsoredTransferIntent/,
  );
});

test("trusted status ACK and background routing use direct sponsored paths", async () => {
  const [status, executionComposition, accountComposition] = await Promise.all([
    readSponsoredModule("status.ts"),
    readFile(
      new URL("../../src/chrome/background/composition/executionRoutes.ts", import.meta.url),
      "utf8",
    ),
    readFile(
      new URL("../../src/chrome/background/composition/accountRoutes.ts", import.meta.url),
      "utf8",
    ),
  ]);
  assert.match(status, /acknowledgeSponsoredTransferIntent\([\s\S]*intentId,[\s\S]*account\.address/);

  assert.match(executionComposition, /sponsoredTransfers\/handlers["']/);
  assert.match(executionComposition, /sponsoredTransfers\/status["']/);
  assert.match(accountComposition, /sponsoredTransfers\/intentStorage["']/);
  assert.doesNotMatch(
    executionComposition + accountComposition,
    /from ["']\.\.\/\.\.\/sponsoredTransfer[A-Z][^"']*["']/,
  );
});
