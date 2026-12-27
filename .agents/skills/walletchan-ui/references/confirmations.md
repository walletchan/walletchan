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

- Compare ordinary requests and custom reviews with the same failing call.
  Check that the notice, Confirm icon and required dialog agree. Cancel must
  return without sending. Repeat with a clean call.
- In both Send directions (many recipients or many tokens), keep the
  direction arrow and shared recipient pill. Verify copy and applicable
  explorer actions even for a single shared recipient. Try a long name.
- Resize the review with short and long network names. Keep **Estimated
  changes** while it fits, then try **Changes** before moving the chain
  pill above it. Keep the info button reachable.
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

## Frames

For eligible batches, keep the choice in Advanced details. Default to
**All or nothing** and name the alternative **By recipient**, **By token**
or **By dapp request**. Keep each original request intact. With details
closed, can the user tell what can still succeed if Call 2 fails? Repeat in
both modes. Count user calls from one, excluding PROOF and VERIFY.

Try a missing gas estimate alone and a predicted revert with a usable
estimate. Both need a second decision. Only the latter predicts failure.
Match the call number in the notice and expanded row. Check actual group
outcomes separately in reopened [Details](activity.md).
