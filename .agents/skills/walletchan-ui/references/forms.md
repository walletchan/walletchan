# Amount and destination forms

Compare [Send](../../../../_docs/design/references/send.png) with [TokenTransfer](../../../../apps/extension/src/components/Transfer/TokenTransfer.tsx)
or [a quoted swap](../../../../_docs/design/references/swap.png) with [SwapFormScreen](../../../../apps/extension/src/components/Swap/SwapFormScreen.tsx).
Offer multiple assets beside the source. Keep direct actions immediate.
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
Edit one row. Check only its amount and dependent totals change. Return
to one asset. Verify amount, destination, Back, requote and continuation.

## Gas Tank funding

Show From once via `DecisionAccountSelector`. Put chain by the asset
chevron. Confirm direct transfers inline with fees. Withdraw via Send’s
field and check Max after fees. For conversions reuse Swap’s picker and
review. Change source and refresh. Check quote, review and prepared swap
or bridge still pay the tank. Check defaults in `useSwapQuotes`
and `prepareBridgeSwap`.

## Recipient field and forwarding

Use Send’s `RecipientIdentity` above the input, right-aligned opposite
the label. Keep avatar, name or short address, copy and explorer menu.
Adjust the parent for long names. Test paste, contacts and a chain switch.

In [ForwardClaim](../../../../apps/extension/src/components/Rescue/ForwardClaim.tsx) place one borderless raised group below
Estimated changes. Put Edit or Reset on its own line at top right when
available. The amber “Forward received tokens to” checkbox takes the label
slot opposite the pill. Input immediately below, then a short consequence.
Check detected amounts, manual edits, NFTs and forwarding off.

For remembered recipients autofill by source. Put the passive Last used
pill inside the input just left of the address book. Hide it on change.
Preserve edits and clearing through late responses. Check switching source,
cancel, save, Back and starting over. Empty or whitespace input stays
invalid even with a preference checked.
