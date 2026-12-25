# Confirmation and review

[Swap](../../../../_docs/design/references/swap-review.png) and [SwapConfirmation](../../../../apps/extension/src/components/Swap/SwapConfirmation.tsx)
guide internal actions. [Batch](../../../../_docs/design/references/batch-swap.png) and [FinancialImpact](../../../../apps/extension/src/components/BatchConfirmation/FinancialImpact.tsx)
guide dapp calls. Reserve banners and queues for dapps.

- Show outgoing and incoming assets once with recipient, marks, network, amounts and fiat.
  Separate estimates from minimums. Keep controls by outcomes and
  [forwarding](forms.md) below receipts. Show allowances, risks and consent.
  Use `CallsReview` for calls and disclosure for raw data.
- For [signatures](../../../../_docs/design/references/signature.png) lead with origin, authority and message.
- Pin `variant="brand"` review and confirm actions. Compare [fees](../../../../_docs/design/references/tx-fees.png) and [approval](../../../../_docs/design/references/tx-approval.png).
  Start with `SwapDecisionSummary`, `BatchDecisionSummary` or the request
  equivalent. Audit [all surfaces](../../../../_docs/TX_CONFIRMATION.md).

## Network fee choices

Use the `FeePaymentSelector` sheet with wallet icons for balances and
amber selection in Midnight. Place Gas Tank directly below native. On hover or
focus beside the label, show Relay fee, refill amount, token and chain
separately from network gas.
Switch methods and check the hint clears.

## Sponsored review

In `Rescue/GuidedReview` lead with From and Recipient. Put errors by each
network (hover or focus for details), removal far right, assets below and
route warnings inline.

Share [GuidedFeeSummary](../../../../apps/extension/src/components/Rescue/Route.tsx) with requests. Keep [payer](pickers.md) above
`NetworkFee` in the footer. Pair chain mark and name with the [RPC pill](settings.md) on the
left. On the right show fiat, muted native cost, tier and chevron opening
`GasFeePopover` with `CustomGasEditor`. Primary action bottom right.
Skip duplicate submission rows, payer steps and separate fee pages.

## Verify decisions under change

- In [multi-token review](../../../../apps/extension/src/components/MultiToken/ReviewScreen.tsx) vary assets and
  networks independently. Check one → many → one, single-chain fee tokens,
  `TransactionsDisclosure`, per-network edits and partial success. Count decisions
  separately from transactions. Never sum unlike gas units.
- Open review while estimates load. Keep signing disabled on stale or invalid
  data. Show each affected network, known cause and remedy. Try two failures,
  change payer, retry an expired quote and remove one failed group. Check
  surviving choices and request counts. Ignore late responses, refresh only
  affected estimates and revalidate at signing.
- Check the first viewport with footer at short and tall heights.
  Test Back, changed consent, device rejection and [history](activity.md).
  `pnpm ui:review rescue --matrix` covers the guided tab. Use [runtime QA](../../../../apps/extension/tests/rescue/README.md)
  for sponsored requests and submission.
