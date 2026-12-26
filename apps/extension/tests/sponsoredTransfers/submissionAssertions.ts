import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

export const readSponsoredModule = (name: string) =>
  readFile(
    new URL(`../../src/chrome/sponsoredTransfers/${name}`, import.meta.url),
    "utf8",
  );

export async function assertSubmissionOrder() {
  const [handlers, authorization, submission] = await Promise.all([
    readSponsoredModule("handlers.ts"),
    readSponsoredModule("authorization.ts"),
    readSponsoredModule("submission.ts"),
  ]);
  const prepare = handlers.indexOf("createSponsoredTransferAuthorization({");
  const persist = handlers.indexOf("saveSponsoredTransferIntent(record)");
  const submit = handlers.indexOf("submitSponsoredTransfer(");
  assert.equal(submit, handlers.indexOf("submitSponsoredTransfer(account"));
  assert.ok(prepare >= 0 && prepare < persist && persist < submit);
  assert.match(authorization, /encryptWithVaultKey\([\s\S]*JSON\.stringify\(payload\)/);

  const finalAccountCheck = submission.indexOf("getAccountById(account.id)");
  const submittingWrite = submission.indexOf('state: "submitting"');
  const post = submission.indexOf("request = fetchTextBounded(");
  assert.ok(finalAccountCheck >= 0 && finalAccountCheck < submittingWrite);
  assert.ok(submittingWrite < post);
  assert.equal(
    (submission.match(/fetchTextBounded\(/g) ?? []).length,
    1,
    "one prepared authorization must have exactly one relayer POST site",
  );
  assert.match(
    submission,
    /catch \(error\)[\s\S]*updateSponsoredTransferIntent\(record\.id,[\s\S]*state: "ambiguous"[\s\S]*outcomeUncertain: true/,
  );
}
