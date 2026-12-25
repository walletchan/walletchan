import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ThemeProvider } from "../../src/theme/ThemeProvider";
import { HardwareAccountSigningStatus } from "../../src/components/HardwareWallet/HardwareAccountSigningStatus";
import { ConfirmationScreen } from "../../src/components/ui/ConfirmationScreen";

function review(submissionLabel?: string, accountType?: string) {
  const children = createElement(ConfirmationScreen, {
    title: "Request", outcome: "Review", actionSummary: "Gas fee",
    actionNotice: accountType && createElement(HardwareAccountSigningStatus, { accountType, active: true }),
    rejectAction: "Reject", confirmAction: "Confirm", submissionLabel,
  });
  return renderToStaticMarkup(createElement(ThemeProvider, { fixedThemeId: "midnight", children }))
    .replace(/<style[^>]*>.*?<\/style>/gs, "");
}

test("submission replaces both actions while preserving fees and signing instructions", () => {
  for (const label of ["Submitting transaction…", "Submitting batch…"]) {
    const html = review(label);
    assert.match(html, /Gas fee.*role="status".*Submitting/s);
    assert.doesNotMatch(html, /Reject|Confirm/);
    assert.equal(html.split(label).length, 2);
  }
  const ready = review();
  assert.match(ready, /Reject.*Confirm/s);
  assert.doesNotMatch(ready, /Submitting/);
});

test("device instructions stay visible above the submission status", () => {
  for (const device of ["Ledger", "Trezor", "GridPlus"]) {
    const html = review("Submitting transaction…", device.toLowerCase());
    assert.match(html, new RegExp("Sign the request .*" + device + ".*Submitting transaction", "s"));
  }
});
