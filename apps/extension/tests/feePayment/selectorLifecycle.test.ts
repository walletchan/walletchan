import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

function readSource(path: string) {
  return readFileSync(new URL(`../../src/${path}`, import.meta.url), "utf8");
}

const source = readSource("components/FeePayment/FeePaymentSelector.tsx");
const quoteHookSource = readSource("components/FeePayment/hooks/useFeePaymentQuote.ts");
const capabilitiesSource = readSource("chrome/feePayment/capabilities.ts");
const quotesSource = readSource("chrome/feePayment/quotes.ts");
const transactionSummarySource = readSource("components/TransactionConfirmation/TransactionDecisionSummary.tsx");
const batchSummarySource = readSource("components/BatchConfirmation/BatchDecisionSummary.tsx");
const crossDappSource = readSource("components/CrossDappBatchConfirmation.tsx");
const safeSummarySource = readSource("components/SafeApprovals/SafeProposalDecisionSummary.tsx");
const internalTransferSource = readSource("chrome/transactions/internalTransfer.ts");
const swapExecutionSource = readSource("components/Swap/executePreparedSwap.ts");
const swapSummarySource = readSource("components/Swap/SwapDecisionSummary.tsx");

test("fee quote loading has a bounded renderer deadline and explicit retry", () => {
  assert.match(quoteHookSource, /QUOTE_REQUEST_TIMEOUT_MS = 30_000/u);
  assert.match(quoteHookSource, /gas quote timed out/u);
  assert.match(quoteHookSource, /quoteRequestSequence\.current \+= 1/u);
  assert.ok(source.includes("error={displayedQuoteError}"));
  assert.match(source, /<FeeQuoteError/u);
});

test("failed quotes are not automatically retried", () => {
  assert.match(
    quoteHookSource,
    /isTokenPayment[\s\S]*!quote[\s\S]*!quoteLoading[\s\S]*!quoteError[\s\S]*!quoteRequestStarted\.current/u,
  );
  assert.match(quoteHookSource, /chrome\.runtime\.lastError/u);
  assert.match(quoteHookSource, /AUTO_REFRESH_LIMIT = 5/u);
  assert.match(quoteHookSource, /gas quote expired/u);
});

test("a completed parent-owned quote survives selector rerenders", () => {
  assert.match(source, /quote: FeePaymentQuoteSummary \| null/u);
  assert.match(source, /const maximumTokenCost = quote\?\.maximumTokenCost/u);
  assert.match(quoteHookSource, /const quoteRequestStarted = useRef\(Boolean\(quote\)\)/u);
  assert.doesNotMatch(
    source,
    /useEffect\(\(\) => \{[\s\S]{0,400}onQuoteChange\(null\)[\s\S]{0,100}\}, \[cancelQuoteRequest/u,
  );
});

test("token estimation uses the shared loader and catalog logos", () => {
  assert.match(source, /<ShapesLoader size="6px" \/>/u);
  assert.match(source, />\s*Estimating Fees\s*</u);
  assert.match(source, /icon: tokenLogo\(option, "24px"\)/u);
  assert.match(source, /logoUrl=\{option\.logoUrl\}/u);
  assert.match(source, /w="full"[\s\S]*justify="center"[\s\S]*Estimating Fees/u);
  assert.match(source, /formatTokenAmount\(option\.balance, option\.decimals\)/u);
  assert.doesNotMatch(source, /Quote calculated after selection/u);
  assert.doesNotMatch(source, />\s*Balance \{formatTokenAmount\(tokenBalance/u);
});

test("fee-option discovery cannot spin forever", () => {
  const optionsSource = readFileSync(new URL(
    "../../src/components/FeePayment/hooks/useFeePaymentOptions.ts", import.meta.url,
  ), "utf8");
  assert.match(optionsSource, /OPTIONS_REQUEST_TIMEOUT_MS = 10_000/u);
  assert.match(optionsSource, /finish\(\[\]\)/u);
});

test("single, batch, cross-dapp, Safe, Swap, and internal-send reviews share the fee-option boundary", () => {
  assert.equal(
    [...capabilitiesSource.matchAll(/return getOptionsForRequest\(/gu)].length,
    5,
  );
  assert.match(
    capabilitiesSource,
    /options\.push\(\.\.\.buildFeePaymentTokenOptions\(/u,
  );
  assert.match(source, /isDisabled=\{disabled \|\| options\.length === 0\}/u);
  assert.match(source, /isDisabled: !option\.available/u);
  assert.match(transactionSummarySource, /<FeePaymentSelector/u);
  assert.match(batchSummarySource, /<FeePaymentSelector/u);
  assert.match(batchSummarySource, /requestKind=\{feePaymentRequestKind\}/u);
  assert.match(crossDappSource, /feePaymentRequestKind="crossDapp"/u);
  assert.match(safeSummarySource, /<FeePaymentSelector/u);
  assert.match(safeSummarySource, /requestKind="safe"/u);
  assert.match(safeSummarySource, /accountId=\{selectedAccount\.id\}/u);
  assert.match(
    capabilitiesSource,
    /!account \|\| !isSafeExecutorAccount\(account\)/u,
  );
  assert.match(
    quotesSource,
    /!account \|\| !isSafeFeeTokenExecutorAccount\(account\)/u,
  );
  assert.match(internalTransferSource, /pinnedTxRequest\(activeAccount,/u);
  assert.match(internalTransferSource, /savePendingTxRequest\(pendingRequest\)/u);
  assert.match(swapSummarySource, /<FeePaymentSelector/u);
  assert.match(swapSummarySource, /requestKind="swap"/u);
  assert.match(swapSummarySource, /accountId=\{accountId\}/u);
});

test("in-wallet swap execution routes token gas through the quote-bound handler", () => {
  assert.match(swapExecutionSource, /feePaymentToken === "token"/u);
  assert.match(swapExecutionSource, /type: "executeSwapWithFeeToken"/u);
  assert.match(swapExecutionSource, /requestId: feePaymentRequestId/u);
  assert.match(swapExecutionSource, /quoteId: feePaymentQuoteId/u);
});
