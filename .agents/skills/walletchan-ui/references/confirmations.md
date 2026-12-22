# Confirmation and review

Use [Swap](../../../../_docs/design/references/swap-review.png) and [SwapConfirmation](../../../../apps/extension/src/components/Swap/SwapConfirmation.tsx)
for internal actions. Use [Batch](../../../../_docs/design/references/batch-swap.png) and [FinancialImpact](../../../../apps/extension/src/components/BatchConfirmation/FinancialImpact.tsx)
for dapp calls. Keep dapp banners and queues specific to external requests.

- Show what leaves and arrives, recipient, asset marks, network, amounts
  and fiat. Distinguish estimates from minimums. Put controls that change
  the outcome beside it. Place [forwarding](forms.md) below receipts.
  Avoid a second transfer summary. Keep allowances, risks and consent
  visible. Use `CallsReview` for calls and disclosure for raw data.
- For [signatures](../../../../_docs/design/references/signature.png) lead with origin, authority and message.
- Pin the decision area. Use `variant="brand"` to review and confirm. Compare [fees](../../../../_docs/design/references/tx-fees.png) and [approval](../../../../_docs/design/references/tx-approval.png).
  Start with `SwapDecisionSummary`, `BatchDecisionSummary` or the request
  equivalent. Audit [all surfaces](../../../../_docs/TX_CONFIRMATION.md).

## Sponsored review

In `Rescue/GuidedReview` group From and Recipient at the top. Each
network gets a heading with errors beside the name (details on hover or
focus), removal at far right, assets below and any route warning inline.

Share [GuidedFeeSummary](../../../../apps/extension/src/components/Rescue/Route.tsx) with requests. Keep [payer](pickers.md) above
`NetworkFee` in the footer. Pair chain mark and name with the [RPC pill](settings.md) on the
left. On the right show fiat, muted native cost, tier and chevron opening
`GasFeePopover` with `CustomGasEditor`. Primary action bottom right.
Skip duplicate submission rows, payer steps and separate fee pages.

## Verify decisions under change

- In [multi-token review](../../../../apps/extension/src/components/MultiToken/ReviewScreen.tsx) vary assets and
  networks independently. Check one → many → one, single-chain fee tokens,
  `TransactionsDisclosure`, per-network edits and partial success. Distinguish
  user decisions from the number of transactions. Never sum unlike gas units.
- Open review while estimates load. Keep signing disabled on stale or invalid
  data. Show each affected network, known cause and remedy. Try two failures,
  change payer, retry an expired quote and remove one failed group. Check
  surviving choices and request counts. Ignore late responses, refresh only
  affected estimates and revalidate at signing.
- At short and tall heights check the first viewport above the actual footer.
  Test Back, changed consent, device rejection and [history](activity.md).
  `pnpm ui:review rescue --matrix` covers the guided tab. Use [runtime QA](../../../../apps/extension/tests/rescue/README.md)
  for sponsored requests and submission.
