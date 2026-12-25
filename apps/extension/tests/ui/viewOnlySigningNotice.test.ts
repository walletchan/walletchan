import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = (path: string) =>
  readFile(new URL(`../../src/components/${path}`, import.meta.url), "utf8");

test("view-only signing prompts place one shared notice in the action bar", async () => {
  const [
    notice,
    stickyActionBar,
    confirmationScreen,
    transaction,
    batch,
    signature,
    permission,
    transactionStatus,
    batchContext,
    transactionNotice,
  ] = await Promise.all([
    source("shared/ViewOnlySigningNotice.tsx"),
    source("ui/StickyActionBar.tsx"),
    source("ui/ConfirmationScreen.tsx"),
    source("TransactionConfirmation/TransactionConfirmation.tsx"),
    source("BatchConfirmation/BatchTransactionConfirmation.tsx"),
    source("SignatureConfirmation/SignatureRequestConfirmation.tsx"),
    source(
      "Erc7715PermissionConfirmation/Erc7715PermissionConfirmation.tsx",
    ),
    source("TransactionConfirmation/RequestStatus.tsx"),
    source("BatchConfirmation/RequestContext.tsx"),
    source("TransactionConfirmation/TransactionActionNotice.tsx"),
  ]);

  assert.match(notice, /View-only accounts can't sign/u);
  assert.match(stickyActionBar, /\{notice &&[\s\S]*?\{notice\}[\s\S]*?<Grid/u);
  assert.match(confirmationScreen, /notice=\{actionNotice\}/u);

  const batchNotice = await source("BatchConfirmation/BatchSignerNotice.tsx");
  assert.match(batch, /actionNotice=\{batchSignerNotice\([\s\S]*?accountType === "impersonator" && !customConfirmHandler/u);
  assert.match(batchNotice, /if \(viewOnly\) return <ViewOnlySigningNotice \/>/u);
  for (const prompt of [signature, permission]) {
    assert.match(
      prompt,
      /accountType === "impersonator"[\s\S]*?<ViewOnlySigningNotice \/>/u,
    );
  }
  assert.match(
    transaction,
    /actionNotice=\{[\s\S]*?<TransactionActionNotice/u,
  );
  assert.match(transactionNotice, /accountType === "impersonator"[\s\S]*?<ViewOnlySigningNotice/u);
  assert.match(transactionNotice, /Developer RPC will send this transaction without a signature/u);

  assert.doesNotMatch(transactionStatus, /impersonated account|Signing is disabled/u);
  assert.doesNotMatch(batchContext, /impersonated account|Signing is disabled/u);
});
