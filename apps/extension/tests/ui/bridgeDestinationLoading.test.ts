import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { CompletedTransaction } from "../../src/chrome/txHistoryStorage";
import BridgeSummary from "../../src/components/TransactionDetails/BridgeSummary";
import { ThemeProvider } from "../../src/theme/ThemeProvider";

function receipt(status: CompletedTransaction["status"], bridge = {}) {
  const tx = {
    chainId: 137, chainName: "Polygon", status,
    bridge: { sourceChainId: 137, destinationChainId: 8453, destinationChainName: "Base", ...bridge },
    ...(status === "failed" && {
      error: "Transaction expired after refill", gasTank: { stage: "paused" },
    }),
  } as CompletedTransaction;
  const children = createElement(BridgeSummary, {
    tx, nativeSym: "POL", explorerBase: "", formatUsd: () => null,
    resolvedChain: undefined, networksInfo: undefined,
    sourceAssetChanges: undefined, destinationAssetChanges: undefined,
  });
  return renderToStaticMarkup(createElement(ThemeProvider, { fixedThemeId: "midnight", children }));
}

test("bridge destination dots only appear while awaiting delivery after source success", () => {
  const dots = /aria-label="Loading"/;
  assert.doesNotMatch(receipt("failed"), dots);
  assert.doesNotMatch(receipt("processing"), dots);
  assert.match(receipt("success"), dots);
  assert.doesNotMatch(receipt("success", { bungeeStatusCode: 5 }), dots);
  const delivered = receipt("success", { destinationTxHash: "0x" + "ab".repeat(32) });
  assert.doesNotMatch(delivered, dots);
  assert.match(delivered, /View destination transaction on explorer/);
});
