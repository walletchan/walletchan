# Search and selection

See archived [token search](../../../../_docs/design/references/sell-token.png) and [network selection](../../../../_docs/design/references/sell-chain.png).
Follow [TokenPickerContent](../../../../apps/extension/src/components/Swap/TokenPickerContent.tsx) and
[BridgeChainTokenPickerScreen](../../../../apps/extension/src/components/Swap/BridgeChainTokenPickerScreen.tsx)
inside [FullScreenPicker](../../../../apps/extension/src/components/ui/FullScreenPicker.tsx).

- Keep search and scope together. Avoid repeating the active chain in every
  heading or giving shortcuts, filters and selection equal emphasis.
- Align identity left, balances and selection right. Center unnamed contacts
  with the avatar. Keep same-symbol assets distinguishable by network and
  contract. Preserve grouping, keyboard navigation and bounded rendering.
- A single choice returns immediately. In Swap keep the opposite asset
  discoverable. Selecting the exact same asset on the same chain clears
  the previous side. Test both directions and the other-chain case.
- On entry reflect existing choices. Keep selections across searches and
  filters. Show how to finish or undo. Restore query, focus and position
  after nested selection, Escape or Back.

Open directly from a cold portfolio, then after a refresh. Compare marks,
balances and fiat values for the same account, chain and contract in Home,
Send and Swap. Try address paste, slow or empty results, missing artwork,
disabled rows and a selected row near the bottom.
