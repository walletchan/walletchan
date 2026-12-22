# Search and selection

See archived [token search](../../../../_docs/design/references/sell-token.png) and [network selection](../../../../_docs/design/references/sell-chain.png).
Follow [TokenPickerContent](../../../../apps/extension/src/components/Swap/TokenPickerContent.tsx) and
[BridgeChainTokenPickerScreen](../../../../apps/extension/src/components/Swap/BridgeChainTokenPickerScreen.tsx)
inside [FullScreenPicker](../../../../apps/extension/src/components/ui/FullScreenPicker.tsx).

- Keep search and scope together. Show the active filter once.
- Align identity left, balances and selection right. Center unnamed contacts
  with the avatar. Keep same-symbol assets distinguishable by network and
  contract. Preserve grouping, keyboard navigation and bounded rendering.
- A single choice returns immediately. In Swap keep the opposite asset
  discoverable. Selecting the exact same asset on the same chain clears
  the previous side. Test both directions and the other-chain case.
- On entry reflect existing choices. Keep selections across searches and
  filters. Show how to finish or undo. Restore query, focus and position
  after nested selection, Escape or Back.

Compare the same holdings across Home, Send and Swap cold and refreshed.
Try address paste, missing art, disabled rows and selection near the end.

## Accounts and payers

- Reuse [AccountSwitcher](../../../../apps/extension/src/components/AccountSwitcher.tsx) and
  [AccountPickerRow](../../../../apps/extension/src/components/AccountPickerRow.tsx).
  In compact rows fit Compromised beside the name or wallet type within
  two lines. Trim long ENS first. Keep the short address, check and actions
  usable. Compare flagged and plain rows in Home and the task picker.
- Use [DecisionAccountSelector](../../../../apps/extension/src/components/RequestConfirmation/DecisionAccountSelector.tsx)
  in `Rescue/PayerPicker`. Right-align avatar, short identity and chevron.
  Allow repeated changes after autofill. When the payer differs from the
  saved default, center “Use as default” just below the selector, no divider.
  Right-align native balances in a single-chain request menu. Omit them in
  the multichain Rescue picker.

## Choose assets

In `RescueHeader` put refresh beside the title and settings at far right.
In `Rescue/Inventory` align the network filter above search on the right.
Below search, put + Add on the left opposite bulk selection or Hide spam.
Show a skeleton on first NFT load. Handle empty, partial and retry states.
Preserve valid selections across refresh.

- Reuse [TokenContractPopover](../../../../apps/extension/src/components/shared/TokenContractPopover.tsx)
  on the mark or symbol through selection and review. Verify copy and
  correct-chain links without toggling the row. Try a 78-digit NFT ID.
  Keep contracts in the popover. Show NFT art, name, chain mark and
  shortened ID with full ID accessible. Protect quantity and checkbox.
