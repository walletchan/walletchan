import { collectSourceFiles } from "./sourceFiles";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";

const componentsUrl = new URL("../../src/components/", import.meta.url);
const appUrl = new URL("../../src/app/", import.meta.url);

const compatibilityFacades = [
  "AssetChangesDisplay.tsx",
  "BatchTransactionConfirmation.tsx",
  "Erc7715PermissionConfirmation.tsx",
  "Erc7715PermissionEditableControls.tsx",
  "SignatureRequestConfirmation.tsx",
  "TokenHoldings.tsx",
  "TokenTransfer.tsx",
  "TransactionConfirmation.tsx",
  "TxDetailModal.tsx",
  "TxDetailScreen.tsx",
  "TxStatusList.tsx",
  "useErc7715PermissionAsset.ts",
];

const pureModules = [
  "app/requestModel.ts",
  "app/home/rpcIssueAlertModel.ts",
  "components/AssetChanges/assetChangesModel.ts",
  "components/Activity/activityModel.ts",
  "components/Settings/addChainModel.ts",
  "components/ClearSigning/formatters/valueFormatters.ts",
  "components/Erc7715PermissionConfirmation/permissionPresentation.ts",
  "components/Portfolio/Holdings/transforms.ts",
  "components/SignatureConfirmation/signaturePresentation.ts",
  "components/TransactionConfirmation/transactionPresentation.ts",
  "components/TransactionConfirmation/transactionNonceModel.ts",
  "components/TransactionConfirmation/transactionValue.ts",
  "components/TransactionDetails/forceInclusionState.ts",
  "components/TransactionDetails/transactionReplacementModel.ts",
  "components/TransactionDetails/formatting.ts",
  "components/Transfer/formatting.ts",
].map((path) => ({ path, url: new URL(`../../src/${path}`, import.meta.url) }));

test("multi-file component domains publish a local audit map", async () => {
  const entries = await readdir(componentsUrl, { withFileTypes: true });

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const directoryUrl = new URL(`${entry.name}/`, componentsUrl);
    const sourceFiles = await collectSourceFiles(directoryUrl);
    if (sourceFiles.length < 2) continue;

    const childNames = await readdir(directoryUrl);
    assert.ok(
      childNames.includes("README.md"),
      `${entry.name}/ has ${sourceFiles.length} source files but no README.md audit map`,
    );
  }
});

test("domain-free mobile primitives do not depend on wallet features or effects", async () => {
  const files = await collectSourceFiles(new URL("ui/", componentsUrl), "ui");

  for (const file of files) {
    const source = await readFile(file.url, "utf8");
    assert.doesNotMatch(source, /\bchrome\./, file.path);
    assert.doesNotMatch(source, /\bfetch\s*\(/, file.path);
    assert.doesNotMatch(
      source,
      /from\s+["'](?:@\/(?:chrome|pages|App)(?:\/|["'])|@\/components\/(?!ui(?:\/|["']))|\.\.\/)/,
      file.path,
    );
  }
});

test("feature components never depend back on the App composition root", async () => {
  const files = [
    ...(await collectSourceFiles(componentsUrl)),
    ...(await collectSourceFiles(appUrl, "app")),
  ];

  for (const file of files) {
    const source = await readFile(file.url, "utf8");
    assert.doesNotMatch(
      source,
      /from\s+["'](?:@\/App|(?:\.\.\/)+App)["']/,
      file.path,
    );
  }
});

test("migrated root facades stay tiny and policy-free", async () => {
  for (const path of compatibilityFacades) {
    const source = await readFile(new URL(path, componentsUrl), "utf8");
    const lines = source.split(/\r?\n/).length;
    assert.ok(lines <= 12, `${path} has ${lines} lines; facades only re-export`);
    assert.doesNotMatch(source, /\b(?:chrome\.|fetch\s*\(|use[A-Z]\w*\s*\()/, path);
    assert.doesNotMatch(source, /\b(?:function|const|let|class)\b/, path);
  }
});

test("pure feature models stay independent of rendering and effects", async () => {
  for (const file of pureModules) {
    const source = await readFile(file.url, "utf8");
    assert.doesNotMatch(
      source,
      /from\s+["'](?:react|@chakra-ui\/react)(?:\/|["'])/,
      file.path,
    );
    assert.doesNotMatch(
      source,
      /\b(?:chrome\.|fetch\s*\(|setTimeout\s*\(|setInterval\s*\()/,
      file.path,
    );
  }
});
