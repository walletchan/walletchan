# Safe Bunker UI

Current flow and background contract:
[_docs/SAFE_BUNKER_IMPLEMENTATION.md](../../../../../_docs/SAFE_BUNKER_IMPLEMENTATION.md).
Use shared semantic tokens/primitives. Bunker request/view DTOs contain no source
phrases, signing keys, signatures or serialized journal transactions. Phrase
import and explicit reveal retain their ordinary trusted-UI/master boundaries.

## Setup

- BunkerSetupIntro / SafeBunkerDraftScreen: info then saved phrase cards. The top
  clickable row aligns icon/name/known-chain logos and a right-edge chevron.
  The row is the sole focus target; logos retain hover names.
- BunkerSourceSetup: ordinary create/import with zero implicit EOAs. Deferred backup
  and later EOA derivation use the normal phrase group/vault lifecycle.
- BunkerNetworkSetup: source name/new badge, Deploy on selector, determined-address
  loader/copy, manual Find, known deployments and explicit Add existing checkboxes.
- useBunkerDiscovery / discoveryModel / BunkerChainPills: source-bound manual probes,
  bounded workers/pages, known deployment retention and canceled late results.
  Unknown/failed chains stay selectable; actual preparation verifies separately.
- BunkerDeploymentFooter: shared payer/gas/Deploy on the network screen as soon as
  a chain is selected. Source/chain changes reset controls. No extra review screen.
- BunkerDeploymentScreen: pending deployment actions from settings only.

Find runs only on button press, including for imported/new phrases. Chain selection
hides or/Find/search response. Fully absent successful search has useful empty copy;
errors never become proof of absence. Add existing sends no tx or forced rotation.
Broadcast selects the pending Bunker and opens Activity; verification enables spending.
No Continue setup list, dedicated phrase ceremony or account-name form exists.

## Requests and payer

- app/bunkerRequestPreload / useBunkerNavigation: preload code/fresh public view
  before navigation, bind identity and reject superseded/locked/removed opens.
  Only code is cached; request/default-payer data is freshly loaded.
- BunkerAccountScreen: seeded confirmation, no duplicate mount fetch, ordered
  refreshes and local rejection masking. Unseeded/recovery entry has a fallback.
- BunkerTransactionConfirmation / requestQueue: shared ConfirmationScreen adapter,
  FIFO navigation, exact review and explicit decisions. Submitted outer effects
  leave approvals and stay in Activity; later execution waits for settlement.
- BunkerAssetPreview / BunkerRotationReview: Safe-owned user intent and exact public
  rotation metadata using the shared owner card/call rows. No derived-address guesses.
- PayerFields uses the shared `hooks/usePayerBalances` reader and `PayerBalance`
  display for deployment and transaction menus. Eligibility comes from safe/accountTypePolicy.
  Bounded configured RPC, chain checks and cancellation prevent stale/false-zero
  labels. Default preference uses a square amber checkbox and belongs to one Bunker.
- BunkerTransactionConfirmation fetches the chain-native USD price through the
  existing background price service. The exact reviewed maximum fee supplies its
  USD estimate and native-token picker summary; missing/invalid prices omit fiat
  without affecting confirmation. Chain-bound state and effect cancellation
  prevent stale price responses after navigation. The same price feeds EOA gas
  presets in this confirmation.
- GasFields / GasEstimate/GasFeeLoading: existing compact fee editor and section
  loading; retain editor state through review. Payer/gas changes invalidate review.
- transport: trusted UI commands; background owns auth, provenance, fees, signing,
  durable exposure, exact retry and settlement.

The renderer stores only an explicit payer override. Otherwise it uses the
operation-bound payer or latest saved default, so refresh can hydrate selection
without undoing user choice. Remember is persisted by the worker with exact outer
bytes before broadcast. Visible balances/preferences/preload snapshots grant no
authority. Only live master sessions may perform Bunker secret/execution commands.

Reject commits before result delivery and does not wait for fee preview. Back from
unsigned settings rotation rejects that exact request; ordinary transaction Back
preserves it. Signed/submitted operations cannot be canceled through rejection.

## Settings and shared integration

BunkerSettingsScreen / useBunkerSettings own name, network, last verified owner,
refresh, normal phrase reveal, explicit rotation and guarded removal. Scroll is
restored through useScreenScrollRestoration with component-local state. There is
no request queue or gas-payer form here. BunkerRotationScreen owns recovery and
owner rotation only. Removal opens the shared AccountRemovalModal directly over
settings; both warning steps count regular and Bunker seed references.

Recovery details/export is absent. Phrase plus chain reproduces identity; Find
locates existing accounts/current owners. Removal requires only seed-backup
acknowledgment through final modal confirmation and live master access. While the
account exists, operational evidence stays encrypted for verification and retry.
Removal clears Bunker records; last-source-account removal also clears the phrase
and seed group. Normal Activity history remains.

Home reuses the ordinary pending banner/list and badge. AccountIdentity supplies
amber Safe logo plus chain badge; source name · Bunker identifies source groups
in Choose account. Account settings remains a separate route from requests.

Swap supplies request-scoped, ephemeral review presentation to BunkerAccountScreen.
It reuses the existing swap overview and call disclosures, while the Bunker
confirmation retains real asset simulation, fee review, impact blocking and
signing authority. Cancel/Back rejects that unsigned intent before returning
to the swap form; presentation never applies to another queued request.

`useNativePriceUsd` supplies deployment and execution fee fiat values.
Native MAX confirmation uses reviewed calls for the list, copy and asset preview;
a new digest remounts the preview after the amount changes. The Bunker staking
wrapper reuses this confirmation's payer, gas and completion behavior.

`BunkerAssetPreview` forwards the standard loading, revert and unavailable
callbacks. Confirmation reuses the EOA `SimulationRevertedBanner` in request
context, `RevertWarning`/`RequestRetryNotice` for gas errors, and
`SimulationFailureConfirmButton` plus its shared predicate for acknowledgement.
It does not own a separate preview-completion lifecycle or revert-only block.
Valid bundler/paymaster review and exact signing checks remain mandatory. Swap's
warning stays outside collapsed transaction details; MAX re-simulation preserves
its prepared gas review while blocking Confirm during preview loading.

Reopened swaps restore the normal Swap overview and acknowledgement from public
bounded journal context. Refresh rejects the unsigned intent before normal Swap
navigation/preparation; signed-race failures reload status. Grouped swaps use the
existing separation action before review. Invalid saved payer projections fall
back to self without rewriting signed requests. MAX reuses the same value-cap
loop for native calls carrying custom calldata.

BunkerExistingImport is the shared verified-existing-account selector for the
in-wallet Bunker setup and onboarding. It supports bounded discovery, per-network
errors, selected imports and explicit continuation after partial success. It
never deploys or derives EOAs. Onboarding enables automatic search and its import
labels; the regular Bunker screen retains the manual Find/Add flow.
