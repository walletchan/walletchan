# Shared network selector audit map

- `NetworkSelectorScreen.tsx` owns the searchable full-screen presentation,
  local search/focus/Escape behavior, optional All-networks choice, and selected
  row treatment. Send and Swap use the transfer variant for pins and single-line names,
  including nested and multi-token pickers. Native symbols remain searchable.
- `NetworkPin.tsx` renders a sibling button for pinning without selecting a network.
- `useNetworkPins.ts` reads and writes the device-local `pinnedNetworkIds` preference.
  A Web Lock serializes edits across views and storage events refresh open pickers.
- `model.ts` owns deterministic eligibility-then-funding ordering. Explicitly
  selectable networks stay above disabled networks; selectable pins come first in pin order. Remaining funded
  networks sort by USD value, followed by Ethereum and then all remaining
  unfunded networks alphabetically.
- `index.ts` is the stable cross-feature export used by Swap, Send, the
  homepage portfolio filter, WalletConnect controls, and the dapp dock's chain
  drawer.

This shared component performs no RPC, signing, or transaction work.
Feature adapters remain responsible for supplying balances, native symbols,
icons, and selection effects.
