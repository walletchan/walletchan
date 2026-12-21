# Amount and destination forms

Compare [Send](../../../../_docs/design/references/send.png) with [TokenTransfer](../../../../apps/extension/src/components/Transfer/TokenTransfer.tsx)
or [a quoted swap](../../../../_docs/design/references/swap.png) with [SwapFormScreen](../../../../apps/extension/src/components/Swap/SwapFormScreen.tsx).
Keep the ordinary action immediate. Offer multiple assets beside the source.
Trace [MultiTokenFlow](../../../../apps/extension/src/components/MultiToken/MultiTokenFlow.tsx) as well as the single editor.

- Group the asset, chain, editable amount, Max, slider and balance. Reuse
  [AmountControls](../../../../apps/extension/src/components/shared/AmountControls.tsx). Keep token and fiat units clear,
  the input flexible and partial decimals intact. In repeated rows align
  amounts and attach removal to the asset so it cannot read as Clear.
- In Send share [RecipientSection](../../../../apps/extension/src/components/Transfer/RecipientSection.tsx) and
  [SendFooter](../../../../apps/extension/src/components/Transfer/SendFooter.tsx) across counts. Keep the signer with the actions.
  Preserve contacts, resolution, network warnings and required consent.
- In Swap keep the destination connected to the source. Preserve slippage,
  price impact and minimum received. Stale estimates cannot enable review.

Run `pnpm ui:review forms --matrix`. Also exercise tiny and high-precision
input, Max with gas reserve, typing then dragging and keyboard endpoints.
Change one row and verify only its amount and dependent totals change.
Remove all but one and check the remaining asset, amount, recipient or
destination and ability to continue. Test Back and a refreshing quote.
