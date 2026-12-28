# Swap and bridge UI audit map

`SwapView.tsx` is the stable public composition root. It chooses between the
form, nested chain/token picker, and confirmation screen, and composes the
feature-local hooks below. Keep it free of RPC/storage implementations.

## Form and presentation

- `nativeSwapToken.ts` seeds the chart shortcut and token picker from the selected network before balances load.
- `ChartSwapBanner.tsx` watches the active tab on public Home. `chartSuggestionCache.ts` holds the last display result in session memory. `chartSwap.ts` resolves token metadata for the native swap entry shared with Buy WCHAN.
- `SwapSubmissionRoute.tsx` puts the shared Rescue RPC drawer trigger beside the network and gas fee in the sticky footer for eligible swaps. Other reviews keep the network in the overview.

- `MinimumReceived.tsx` shares the quote disclosure between swap and bridge.
- `SwapFormScreen.tsx` lays out the form and sticky review action.
  Price-impact warnings use the shared `WarningAcknowledgementPopover` directly
  above that action; both the button and preparation handler require its checkbox.
- `../Staking/FeeTiers.tsx` displays the account's Base vault share tier.
  Inspecting a different tier only changes the drawer details.
  Stake leaves Swap for the standalone staking screen. Back starts a new swap.
  Buy WCHAN opens the Base ETH → WCHAN pair.
  The fee row shows the tier schedule before quoting. Once quoted,
  `quotedFee.ts` supplies the wallet rate to both the row and quote details.
  Only the quote API determines the charged fee.
- `SellTokenCard.tsx` owns sell amount, USD mode, balance, and the same compact
  amber rounded-square slider used by Send.
- `BuyTokenCard.tsx` owns the read-only quoted output and the shared slippage
  trigger. Presets and custom edits apply together on Apply or Enter. Closing
  the drawer discards edits without requesting a quote.
- `SwapQuoteSection.tsx` renders quote details, bridge recovery, ETA and warnings.
- `SwapTokenControls.tsx` contains address actions and the direction icon.
- `SwapConfirmation.tsx` reviews staged same-chain and bridge actions.
- `ReviewDestination.tsx` shares exact minimum and recipient rows with multi-token reviews.
- `TransactionsDisclosure.tsx` groups calls for Swap and single-network multi-token reviews.
- `SwapDecisionSummary.tsx` keeps the pinned signer, shared fee-token selector,
  and native multi-call gas editor in the non-scrolling confirmation footer.
- Picker modules (`BridgeChainToken*`, `TokenPicker*`, and `TokenSelector`) own
  token and network selection. `TokenPickerContent` puts holdings first and
  integrates popular choices into the catalog. Only contract identity, never
  a shared symbol, can remove a duplicate.
- `useTokenPage` and `TokenPageControls` share a 60-row page across local
  results and background search. Send browses the catalog directly. Swap
  and Bridge supplement Bungee results only during search.

Send and Swap share the network switcher in the picker header. It opens a
searchable nested screen. Selection updates the owning Send, sell, or receive chain and returns
to the refreshed token list without committing a token choice.
In the single swap form, both pickers show the full list. Selecting the other
field's asset on the same chain moves it to the edited field and clears the
previous field, amount and quote. The flip button still exchanges both sides.
For Safe accounts, both sell and receive browsers keep undeployed networks
visible but disabled, rank verified deployments first, and constrain the
generic cached-token default to that verified set.

Both cards use Send's shared asset selector above the amount and conversion.
The pay card puts the compact slider between the amount and balance. The network button opens
a searchable list ordered by pins, then portfolio value, followed by Ethereum and then
the remaining unfunded networks alphabetically. The token button opens holdings and
catalog discovery for the selected network. The network browser is the shared
wallet selector also used by Send and homepage portfolio filtering. A
generic Swap entry chooses the highest-value holding on the first eligible
pinned network with funds. If none qualifies, it uses the highest-value funded
holding across eligible networks. Asset-row entry honors its explicit token. The
asset-row token is seeded synchronously from the navigation payload so its
symbol, logo, balance, and price render on the first Swap frame; catalog and
onchain hydration refresh that same selected asset afterward. The
form infers same-chain swap versus bridge from the selected pair, keeps route
and fee detail behind the minimum-received disclosure, and leaves custom
slippage available in its bottom sheet. Amber is reserved for active routing
controls and the sticky review commitment.

Presentation modules receive state and callbacks. They must not add runtime
message, RPC, or storage effects except the existing explorer/copy actions in
`SwapTokenControls.tsx`.

## State and effects

- `useSellTokenData.ts` loads the cross-chain catalog and hydrates missing sell
  balances/prices. It retains a 200-asset interaction projection and pins
  native/custom/recent/selected assets before live balance verification.
- `useBuyTokenData.ts` resolves selected buy-token metadata and price.
- `useSwapAmount.ts` owns amount-mode and balance-slider transformations.
- `useSwapSlippage.ts` owns the `swapSlippageBps` sync-storage preference.
- `useSwapQuotes.ts` owns debounced 0x/Bungee indicative quotes and destination
  native-token recovery metadata.
- `priceImpact.ts` excludes the bounded WalletChan fee from the USD comparison for single and multi-token quotes. Received amounts remain net.
- `useSwapPriceImpactDecision.ts` binds the footer checkbox/disclosure to the
  exact quote, account, token pair, amounts, prices, chains, slippage, loading,
  and picker state. Changes reset acknowledgement synchronously, including
  changing away and back. The existing >3% warning and >10% critical thresholds
  remain; missing price data still yields no price-impact decision.
- `useImpersonatedSwapPolicy.ts` mirrors the exact selected-RPC developer flag
  for confirmation presentation; the background remains authoritative.
- `usePreparedSwap.ts` stages confirmation state and coordinates preparation
  and final execution. Its independent firm-quote impact decision uses the
  prepared sell/buy amounts and prices. A new request resets acknowledgement;
  refresh/cancel invalidates stale callbacks. Both the confirm button and the
  submission handler require acknowledgement before execution or Safe proposal
  creation. `SwapPriceImpactNotice.tsx` shares the warning across both screens.

## Transaction boundaries

- `prepareSellAmount.ts` parses the sell amount and clamps ERC-20 amounts to the live balance for both routes.
- `prepareSameChainSwap.ts` obtains a firm quote and stages allowance, Permit2,
  and swap calls.
- `swapValue.ts` checks each firm native debit before calls are grouped.
- `prepareBridgeSwap.ts` refreshes the expiring Bungee route and stages approval
  and bridge calls.
- `swapBatchPlan.ts` preserves the Bankr atomic, private-key/seed EIP-7702, and
  sequential fallback decision. Ledger and Trezor always use individual
  transactions; the confirmation uses the shared hardware waiting banner and
  disables fee edits and navigation while submitting.
- `executePreparedSwap.ts` is the irreversible runtime-message boundary for
  Bankr batch, local EIP-7702, sequential signed execution, quote-bound
  token-paid execution, and developer-RPC impersonated execution.
- `swapViewTypes.ts` and `swapViewUtils.ts` contain shared contracts and pure
  adapters (apart from the documented delegate-status runtime message).

Dependencies point from `SwapView` → hooks/coordinators → preparation/execution
boundaries. Presentation must not import preparation or execution modules.
Preserve account pinning and all private-key, seed-phrase, view-only, and Bankr
branches when changing this domain.

UI architecture tests live under `tests/ui/`; transaction behavior remains
covered by the existing swap, batch, local-signing, and security suites.

- BunkerSwapConfirmation combines the embedded SwapConfirmation body with the
  existing BunkerAccountScreen controller. SwapConfirmationActions owns the
  ordinary EOA/multisig footer; it never owns Bunker signing. Preparation stages
  one unsigned Bunker intent, preserving the actual account type and firm-quote
  impact guard. Shared Bunker controls handle gas, rotation and completion.
  Inline creation retains pending metadata without triggering generic navigation.

Estimated changes for Bunker swaps live inside the shared Transactions collapse.
The collapse keeps children mounted while closed so simulation still drives the
Bunker confirmation guard. No separate Request details section is rendered.

`useBunkerSwapPresentation.tsx` reconstructs a reopened Bunker swap using the
existing SwapConfirmation/price-impact components. It also owns the one-shot
resume trigger after normal form readiness. Durable context contains inputs,
never acknowledgement state. Inline and restored Refresh use the same pinned
account navigation and ordinary firm-quote preparation after unsigned rejection.

The optional MultiToken screen shares the buy controller, slippage preference,
price-impact acknowledgement, preparation and execution adapters. It defers
batch planning until all firm calls for a network are ready. See
`../MultiToken/README.md` for selection, gas and submission boundaries.

- useRescueRecipient.tsx adds a recipient to compromised swap and bridge forms.
  ReviewDestination.tsx checks the destination. RescueSwap.tsx retains firm
  price-impact consent and uses the shared rescue payer footer.
  Both preparation helpers request the alternate recipient and carry the
  worker quote pin for the sponsored transaction.

Gas Tank Retry restores the reviewed amount, assets, networks and slippage.
The ordinary form refreshes balances and quotes. No previously prepared
transaction, signature, approval or fee choice is restored.
