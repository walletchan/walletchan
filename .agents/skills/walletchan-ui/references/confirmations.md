# Confirmation and review

Start with [the swap](../../../../_docs/design/references/swap-review.png) and [its layout](../../../../apps/extension/src/components/Swap/SwapConfirmation.tsx)
for a wallet-initiated exchange. For a dapp or several calls, inspect
[the batch](../../../../_docs/design/references/batch-swap.png) and [its impact section](../../../../apps/extension/src/components/BatchConfirmation/FinancialImpact.tsx).
An internal action needs no invented dapp banner or queue.

## Compose a decision

- Pair each asset mark, network and amount with its fiat value. Show what
  leaves and arrives together. Identify the recipient for sends. Distinguish
  estimates from minimums. Reuse token and address controls.
- Keep allowances and meaningful risk visible. Use [CallsReview](../../../../apps/extension/src/components/BatchConfirmation/CallsReview.tsx)
  for call details. Keep raw data behind disclosure.
- Group signer, fee choice, gas and actions in [SwapDecisionSummary](../../../../apps/extension/src/components/Swap/SwapDecisionSummary.tsx),
  [BatchDecisionSummary](../../../../apps/extension/src/components/BatchConfirmation/BatchDecisionSummary.tsx) or the corresponding request summary.
  Preserve validation and consent. Compare [fee payment](../../../../_docs/design/references/tx-fees.png) and [approval](../../../../_docs/design/references/tx-approval.png).
- For [a signature](../../../../_docs/design/references/signature.png), lead with origin, authority and message.

## Vary assets and source networks independently

Inspect [ReviewScreen](../../../../apps/extension/src/components/MultiToken/ReviewScreen.tsx). Compare one input, several on
one source chain and several across chains. Align outgoing values and show
the shared result once. Removing extra inputs should leave a familiar review.

- One source uses [TransactionsDisclosure](../../../../apps/extension/src/components/Swap/TransactionsDisclosure.tsx) and the standard fee footer,
  including eligible fee tokens. Expand and collapse. Count approvals in
  the execution plan without repeating call labels outside it.
- Across chains retain per-network fee edits, independent outcomes and
  partial failure information. Never sum raw gas in different currencies.

Check the first viewport above the actual footer at short and tall heights.
Exercise contract consent, unavailable fees, a changed quote, device rejection
and Back where applicable. Keep required risks reachable and stale plans
blocked. See the [confirmation audit](../../../../_docs/TX_CONFIRMATION.md).
