import assert from "node:assert/strict";
import test from "node:test";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ThemeProvider } from "../../src/theme/ThemeProvider";
import { GasTankShortcut } from "../../src/components/GasTank/GasTankShortcut";
import { WithdrawalReceipt } from "../../src/components/GasTank/WithdrawalReceipt";

function receipt(props: Partial<ComponentProps<typeof WithdrawalReceipt>>) {
  const children = createElement(WithdrawalReceipt, {
    status: "success", amount: "24.81", recipient: "Trading", ...props,
  });
  return renderToStaticMarkup(createElement(ThemeProvider, { fixedThemeId: "midnight", children }))
    .replace(/<style[^>]*>.*?<\/style>/gs, "");
}

test("withdrawal separates received USDC from total tank debit and links the Base transaction", () => {
  const hash = "0x" + "ab".repeat(32);
  const html = receipt({ fee: "10000", txHash: hash });
  for (const text of ["Gas Tank", "Trading", "Transaction", "View withdrawal on Base explorer", "Confirmed", "−$24.82", "Received", "24.81 USDC", "$0.010", "24.82 USDC", "/tx/" + hash])
    assert.ok(html.includes(text), text);
  assert.match(receipt({ amount: "0.000001", fee: "1" }), /0\.000002 USDC/);
});

test("only the home shortcut masks the Gas Tank amount", () => {
  for (const hidden of [true, false]) {
    const children = createElement(GasTankShortcut, { hidden, balance: "$24.82", onOpen() {} });
    const html = renderToStaticMarkup(createElement(ThemeProvider, { fixedThemeId: "midnight", children }));
    assert.equal(html.includes("**.**"), hidden);
    assert.equal(html.includes("$24.82"), !hidden);
  }
});

test("unsettled withdrawals never claim receipt or link to a missing transaction", () => {
  for (const status of ["failed", "pending"] as const) {
    const html = receipt({ status });
    assert.match(html, /Requested/);
    assert.doesNotMatch(html, /Received|Total debited|Base explorer|−\$/);
  }
  const reverted = receipt({ status: "failed", fee: "15000", txHash: "0x" + "ab".repeat(32) });
  assert.match(reverted, /0\.015 USDC/);
  assert.doesNotMatch(reverted, /24\.825/);
});
