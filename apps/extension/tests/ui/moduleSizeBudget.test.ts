import { collectSourceFiles, type SourceFile } from "./sourceFiles";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const DEFAULT_MAXIMUM_LINES = 400;
const sourceUrl = new URL("../../src/", import.meta.url);

// These are migration ratchets, not acceptable end-state sizes. Lower or
// remove an entry whenever its module is decomposed; never raise one to make a
// feature fit. Frozen preview fixtures remain listed so growth stays explicit.
const transitionalBudgets: Record<string, number> = {
  // Safe adds account-aware provider routing and fail-closed surface dispatch;
  // presentation remains extracted to app/SafeAppSurfaces.tsx.
  "App.tsx": 3_480,
  "components/AccountSettings.tsx": 934,
  "components/AddAccount.tsx": 679,
  "components/BatchCallsList.tsx": 799,
  "components/CalldataDecoder.tsx": 460,
  "components/ERC20ApproveDisplay.tsx": 670,
  "components/EditDelegateScreen.tsx": 560,
  "components/Erc7715PermissionConfirmation/Erc7715PermissionEditableControls.tsx": 778,
  "components/GasEstimateDisplay.tsx": 759,
  "components/MultiTxGasEstimateDisplay.tsx": 1_397,
  "components/PortfolioTabs.tsx": 535,
  "components/ScreenTransition.tsx": 489,
  "components/SeedAddressPicker.tsx": 545,
  "components/SeedPhraseSetup.tsx": 590,
  "components/Settings/AddChain.tsx": 498,
  "components/Settings/Chains.tsx": 453,
  "components/Settings/EnsBrowsingSettings.tsx": 666,
  "components/Swap/BridgeChainTokenModal.tsx": 582,
  "components/Swap/SwapConfirmation.tsx": 674,
  "components/UnlockScreen.tsx": 440,
  "components/shared/PrivateKeyInput.tsx": 405,
  "pages/EnsSetupKubo.tsx": 467,
  "preview/PreviewScreens.tsx": 730,
  "preview/fixtures.ts": 672,
  "preview/previewChrome.ts": 1_207,
};

async function getRendererSourceFiles(): Promise<SourceFile[]> {
  const directories = [
    "app",
    "components",
    "contexts",
    "hooks",
    "pages",
    "preview",
    "theme",
  ];
  const nested = await Promise.all(
    directories.map((directory) =>
      collectSourceFiles(new URL(`${directory}/`, sourceUrl), directory),
    ),
  );
  return [
    { path: "App.tsx", url: new URL("App.tsx", sourceUrl) },
    ...nested.flat(),
  ];
}

test("renderer modules stay within default or ratcheting size budgets", async () => {
  const files = await getRendererSourceFiles();
  const encounteredBudgets = new Set<string>();

  for (const file of files) {
    const source = await readFile(file.url, "utf8");
    const lineCount = source.replace(/\r?\n$/u, "").split(/\r?\n/).length;
    const transitionalBudget = transitionalBudgets[file.path];
    const maximumLines = transitionalBudget ?? DEFAULT_MAXIMUM_LINES;

    if (transitionalBudget !== undefined) {
      encounteredBudgets.add(file.path);
      assert.ok(
        lineCount > DEFAULT_MAXIMUM_LINES,
        `${file.path} is now ${lineCount} lines; remove its stale transitional budget`,
      );
    }

    assert.ok(
      lineCount <= maximumLines,
      `${file.path} has ${lineCount} lines; renderer budget is ${maximumLines}`,
    );
  }

  assert.deepEqual(
    [...encounteredBudgets].sort(),
    Object.keys(transitionalBudgets).sort(),
    "Remove budgets for deleted or moved renderer modules",
  );
});
