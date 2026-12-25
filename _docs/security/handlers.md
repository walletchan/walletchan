# Worker authorization and privileged routes

## Security-Sensitive Message Handlers

These are the message handlers composed by `background.ts` and its focused
transport routers that touch secrets, modify accounts, or have destructive
effects. Each must be audited when changed.

### External provider ingress policy

Untrusted page and WalletConnect input share the effect-free validators under
`chrome/provider/`. `messageValidation.ts` caps the complete injected envelope
before background dispatch. Focused validators separately freeze request-id
syntax, URL length/policy, transaction calldata and uint256 quantities,
signature method/signer/payload shape, `wallet_sendCalls` count/data/value
limits, and EIP-3085/EIP-747 metadata. WalletConnect and batch intake call the
same payload validators directly, so they do not rely on another transport
having validated first. `chainBoundary.ts` never coerces arbitrary values and
requires the requested chain to equal the content-script-attested active chain
for every state-changing injected route. No provider-policy module may access
Chrome storage, fetch, credentials, secrets, signing, or broadcasting.

### Gas Tank balance, funding, withdrawals and refills

`getGasTankBalance` is a wallet UI read. The requesting seed, imported-key or hardware
account must remain eligible and uncompromised. Management reads use the viewed tank.
Fee picker reads use only the sender’s assigned tank. The trusted UI can edit
assignments atomically under master authorization with an expected version.
Require the stored account address and an existing tank for each grant.
The trusted UI route `gasTankSelection` requires live master authority. First top up
can generate an encrypted phrase with the existing phrase-only writer. The backup
reminder is independent of eligibility. Submitted jobs retain their original seed
ID and match their approved tank address to the settlement checkpoint. Signing uses the reviewed source and tank across account switches.
The worker rechecks master authority around decryption and
before disclosing the derived address to the configured Base RPC. It checks
the requesting account, tank seed and auth epoch again before returning decimal base units.
A change in global or per-tab selection alone does not invalidate the read.
Only the final hardened index varies. The worker serializes allocation and
rechecks seed membership and master authority before registry writes. An explicit
discovery request checks at most ten derived addresses individually against Base.
Separate RPC calls can still be correlated. Errors omit upstream details.

`gasTankFunding` is restricted to wallet UI with the same seed checks. The
worker builds a direct transfer locally or supplies payer and tank to the
existing 0x or Bungee quote path. Check available Base swap simulation logs.
Trust the Bungee route without requiring a particular source dispatch event.
Verify the USDC minimum on the destination receipt. Confirmation consumes
a single-use worker quote and rechecks the payer, tank, network and expiry
before using the ordinary swap signer. The tank never signs a deposit.
Activity checks the Base receipt before marking a credit delivered.

`quoteGasTankRefill` is restricted to wallet UI. The worker resolves a
pinned transaction, stored batch or locked internal swap. Require a matching
sender permission before quoting. Bind the revision to the review, recheck it
at each dispatch, after the response and through signing and queue handoff.
Revocation aborts outstanding quotes but cannot undo prior disclosures or
redirect confirmed work. Only the approved pair is used to obtain an
exact-output quote via the server with 50 bps slippage tolerance. An unavailable
RPC simulation does not block a refill. Explicit reverts still block it. A one-use ID binds the original review.
`executeSwapWithGasTank` accepts only wallet UI. Rebuild atomic calls and
check the reviewed delegation, inner value, gas overhead and earliest
route deadline. For sequential swaps, attempt to simulate the ordered calls and reserve
the sum of their maximum fees. Require a successful receipt before signing
each dependent step. Never resume an interrupted broadcast by replaying it.
For assembled batches, compare the stored draft with the quoted snapshot,
consume it on acceptance and recheck all source permissions before the
refill and atomic send. Return the original hash to each source without
clearing subsequent drafts. Recheck WalletConnect authorization before spending and
sending. Only the original hash is returned for a single request. The worker
rebuilds the cross-chain order and both typed messages, checks source and destination
refund beneficiaries and signs only the reconstructed pair. Signed permits
go directly to Relay. Relay chooses the swap source. On Base the worker
trusts Relay’s choice of swap contract and calldata. It binds the route
to the exact approval and recipient payout in the Permit2 witness. Only the reviewed atomic swap with an exact USDC approval
and a bounded paymaster allowance may be submitted through Pimlico. The
worker verifies the UserOperation event, USDC debit and native balance
before broadcasting the original transaction. A separate approval for the original transaction is
bound to the same request, gas, nonce, network and two-minute deadline.
For single hardware sends the device signs the exact EIP-1559 transaction
before the worker authorizes a refill. Verify the signer and serialized
fields before funding and after delivery. Only native browser session
storage may hold those bytes. Clear them before broadcast, on failure or
when handling expiry. The two-minute limit controls wallet submission.
It cannot revoke a signature. No asynchronous device prompt is needed.
A session alarm can reconcile a submitted job but cannot resend permits
or retry a transaction after the broadcast checkpoint. After a full browser
restart the durable checkpoint only reconciles receipts and restores missing
results for known hashes. Discard prepared operations before submission.
For ambiguous submissions check finalized Base permit use after expiry.
Check refund receipts for a tank USDC credit or native return to the sender. A late
delivery requires a fresh transaction request. The fee drawer and worker
reserve the transfer value before checking the maximum gas shortfall.

`gasTankWithdrawal` requires trusted wallet UI and the same seed
checks. History reads local tank transfers. Quotes disclose the tank and
transfer details to the WalletChan Pimlico proxy and Pimlico for estimation.
Confirmation consumes a single-use, 45-second worker quote. The worker
rechecks authority, network, delegation, nonces, balance and allowance.
Only a Base USDC transfer with an optional bounded paymaster approval and
necessary reset can be signed. First use can authorize the official Base
delegate. Signed operations go through the existing UserOperation journal
and receipt checks. No agent or dapp can request a tank signature.

### Secret-Exposing Handlers

| Handler             | What It Exposes                                               | Guard                                                  |
| ------------------- | ------------------------------------------------------------- | ------------------------------------------------------ |
| `getCachedApiKey`   | `background/bankrCredentialRouter.ts` returns plaintext API key to caller | Exact extension page sender, master session, auto-lock timeout checked |
| `revealPrivateKey`  | Returns plaintext private key                                 | Requires password verification + blocks agent password |
| `getCachedPassword` | Returns `hasCachedPassword` boolean (not the password itself) | `wallet-ui` audience in `background/messageAccessPolicy.ts` |

### Secret-Modifying Handlers

| Handler                            | What It Modifies                                                                                                             | Guard                                      |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| `saveApiKeyWithCachedPassword`     | Legacy compatibility message; returns an error and performs no mutation so a credential-only update cannot bypass account binding | Extension-only; fail closed                |
| `saveBankrApiKeyAndAddress`        | `background/bankrCredentialRouter.ts` cryptographically verifies a harmless `/wallet/sign` challenge against the proposed address, then atomically overwrites the encrypted API key and Bankr account row before best-effort mirrors | Master session and prepared auth epoch required; agent blocked |
| `changePassword`                   | Re-verifies the current master password; proves the general wrapper recovers the non-empty Bankr credential and every local key with the correct account address, and proves the V2 mnemonic wrapper recovers every valid phrase/seed account before clearing factors; atomically re-wraps general/mnemonic keys, re-encrypts V1 phrases, and completes residual API/`pkVault` migrations | Agent password blocked |
| `addBankrAccount`                  | Verifies the API signer/address, atomically commits credential + row, and enforces one wallet-wide Bankr account for new adds | Master session required; agent blocked     |
| `addPrivateKeyAccount`             | Adds new entry to encrypted private key vault using the cached vault key after biometric/master unlock, or password fallback for legacy wallets | Agent password blocked                     |
| `addSeedPhraseGroup`               | `mnemonic/accountHandlers.ts` creates/imports a seed group using the cached V2 mnemonic key after biometric/master unlock, or master-password encryption for V1 wallets | Agent password blocked                     |
| `deriveSeedAccount`                | `mnemonic/accountHandlers.ts` decrypts V2 with the cached mnemonic key (or V1 with the master password) and stores derived keys in `pkVault` | Agent password blocked                     |

### Account-Modifying Handlers

| Handler                    | Effect                                           | Guard                              |
| -------------------------- | ------------------------------------------------ | ---------------------------------- |
| `removeAccount`            | Runs Shield safety before dapp revocation and again inside the final account/secret lock, then revokes exact-origin grants and deletes the reference; never exposes the fallback account as an implicit replacement | Agent blocked; unresolved/ambiguous Shield operations, active ragequit, unspent commitments, or unverifiable privacy identity block removal |
| `reorderAccounts`           | Reorders account metadata without changing account identity or secrets; validates an exact ID permutation under the shared account lock | `wallet-ui` audience policy |
| `setActiveAccount`         | Changes active account + updates storage address | `wallet-ui` audience policy |
| `setTabAccount`            | Validates account selection; connected/pending dapp tabs retain an override and refresh the shared fallback, while ordinary tabs update only that fallback and clear stale overrides | `wallet-ui` audience policy |
| `updateAccountDisplayName` | Changes display name                             | `wallet-ui` audience policy |

Account metadata uses a stable `accountStorage.ts` facade over independently
reviewable repository, selection, Bankr, local/view-only, seed-account, and
seed-group modules. The split does not change the `accounts`, `activeAccountId`,
`tabAccounts`, or `seedGroups` storage schemas. Bankr metadata and its prepared
encrypted credential still commit in one local-storage write; secret vault
material remains outside the account metadata domain.

### Destructive Handlers

| Handler          | Effect                      | Guard                                         |
| ---------------- | --------------------------- | --------------------------------------------- |
| `resetExtension` | After the exact Shield-risk acknowledgement gate, wipes wallet identity state, pending queues, WalletConnect routing, cross-dapp batches, tx history, wallet portfolio state, transient result keys, all Privacy Pools IndexedDB databases, and session auth state via the stable `walletResetStorage.ts` facade plus explicit database deletion | Agent password blocked |
| `lockWallet`     | Clears all in-memory caches, revokes the durable restorable-session recovery half first, then independently clears the browser-session half. Either confirmed deletion is sufficient; if both fail the UI blocks on an explicit retry state instead of claiming success. Successful lock tells open UI surfaces to suppress their biometric auto-prompt in renderer memory. | None needed (user-initiated, non-destructive) |
| `clearTxHistory` | Deletes transaction history | `wallet-ui` audience policy |

### Extension-Only UI Reads and Actions

`background/messageAccessPolicy.ts` is the exhaustive audience manifest for the
main `background/messagePipeline.ts` router. Any message owned by popup/sidepanel/onboarding UI
that reads wallet state, account metadata, chat history, pending-request
details, transaction history/status, session/auth status, clear-signing
preferences/cache, or mutates extension-only state must be classified exactly
once as `wallet-ui`. Provider-facing routes must be deliberately classified as
`provider` and still pass external envelope validation. A router case without a
classification fails the security test suite. Current examples include:

The gate uses `isTrustedWalletUiSender()` and accepts only the top-level
`index.html` and `onboarding.html` documents at WalletChan's exact extension
scheme + host. It does **not** trust an arbitrary `chrome-extension://` or
`moz-extension://` URL. The web-accessible ENS documents (`browse.html`,
`interstitial.html`, `ens-error.html`, `setup-kubo.html`) are authorized only
for their exact message/page combinations in
`ensBrowsing/senderAuthorization.ts`; `ensBrowsing/handlers.ts` remains only
the stable message-entry facade. The top-level `browse.html` launcher may call
`ens-list-connected-dapps`, which returns only a 24-entry display projection of
`dappPermissions`: canonical origin-derived hostname, bounded title, sanitized
public raster URL, and last-used timestamp. Embedded launcher frames, ordinary
sites, and other extension pages fail authorization before permission storage
is read. The projection excludes account addresses and unrecognized stored
fields. These documents
cannot call wallet UI, account, auth, or secret handlers. The exact top-level
`browse.html` document may also call `ens-revoke-connected-dapp` with one
HTTP(S) origin. That route normalizes the origin and delegates to the complete
dapp revocation lifecycle: permission deletion, pending-request cancellation,
matching-tab account cleanup, page notification, and a permission-change
broadcast. It cannot grant access, choose an account, reveal account metadata,
or delete the separate non-secret favorite record. Connected favorites extend
the existing `ensBookmarks` record only with a normalized HTTP(S) origin; an
invalid or non-HTTP(S) `launchUrl` is discarded before persistence or launch.
Favorite reordering may additionally store a numeric display-only `sortOrder`
on those same non-secret records. Reordering neither changes the launch target
nor grants, revokes, or reads dapp permissions or account data.
`explorer.html` is separately web-accessible so the content script can embed a
style-isolated decoder inside configured explorer `/tx/<hash>` Input Data
sections. WalletChan is selected by default, so the content script creates the
document as soon as a supported transaction page and native Input Data section
are recognized. The resulting RPC and decoder traffic remains public-metadata
only. It is never a trusted wallet UI: the exact document is accepted only by
`explorerTransaction/messageRouter.ts`, which requires its Chrome-attested tab
URL to remain a configured explorer page. Top-level instances therefore fail
authorization. That router
re-resolves Chrome-attested `sender.tab.url` against normalized built-in/custom
explorers, binds metadata requests to the matched chain ID, and permits only
calldata descriptor lookup, public token metadata, and a bounded random-token
resize/dismiss relay back to the top-frame content script. It cannot read
accounts, history, sessions, credentials, pending requests, or secrets, and it
exposes no signing or submission effect.
The same exact top-level launcher may call `ens-search-dapp-directory` with one
user-entered query. The background trims and caps it at 120 characters, sends
only that query to the exact DefiLlama HTTPS search endpoint, and applies a
5-second deadline, 64 KiB response ceiling, redirect rejection, omitted
credentials/referrer, and JSON validation. Its renderer projection is capped at
eight records and retains only a bounded name, credential-free HTTPS route,
derived hostname, and sanitized raster logo URL. No account, permission,
credential, browsing-history, or resolver-cache data is sent to DefiLlama. The
DefiLlama key is an intentionally public client key shared with the website OS
build, is confined to the background bundle at runtime, and grants no wallet
authority. Direct launcher navigation likewise accepts only credential-free
HTTPS URLs up to 2,048 characters; ordinary HTTP input fails closed.
The trusted connection screen sends only an opaque pending request ID to
`getDappConnectionReputation`. The service worker re-resolves the Chrome-attested
hostname and checks local datasets; renderer-supplied hostnames are ignored.
This path never initiates a remote request. Custom allowlist subdomains remain
explicit and dot-boundary checked; threat/fuzzy matches win over recognition.
Connection icons use packaged/browser-cache/raster-data sources or no icon,
never automatic remote favicon fetches. `getDappConnectionFavicon` is wallet-UI-only
and accepts only a pending request ID. The background verifies that request’s
live tab still has its exact origin, builds the same-extension Chrome favicon
cache URL internally, and returns only signature-checked PNG data (128 KiB cap,
1.5-second fetch timeout). Caller-supplied page/icon URLs are ignored. No remote
or Firefox fallback is introduced. The explicit launcher directory search
and optional ENS contenthash provenance retain their separate network behavior.
The exact launcher may also call `ens-cache-browser-image` with a public image
URL returned by the directory or connected-dapp projection. This is a distinct
message from trusted wallet UI image requests and exposes only the existing
avatar cache's public-HTTPS validation, redirect/size/MIME limits, raster
decode, and WebP re-encode result. Embedded launchers and ordinary sites cannot
invoke it, and the renderer never receives remote bytes or assigns the remote
URL directly to `<img>`.
Suggestion navigation uses the separate `ens-open-dapp-url` route. Only the
exact top-level `browse.html` launcher may invoke it, and the background accepts
at most 2,048 characters, reparses the URL, requires HTTPS with a hostname,
rejects embedded credentials, and creates one active tab. Embedded launchers,
ordinary sites, HTTP URLs, and malformed values cannot use the route. The
adjacent star action writes only the existing non-secret, origin-normalized
bookmark projection and never grants or changes dapp permissions.
`popup-wake`, `ui-keepalive`, and onboarding worker-only ports use the same
sender check so a content script or embedded web-accessible page cannot forge
wallet presence. Each main wallet document creates one random,
renderer-memory-only `surfaceId`, registers it exactly once, and includes it in
the secret-free 20-second heartbeat. The background rejects malformed,
duplicate, or changing IDs and tracks a bounded ID set. A registered wallet
surface pauses finite inactivity expiry; its last disconnect starts the timer.
Authenticated heartbeat/lease metadata lets the same renderer prove continuous
presence after a worker restart, while a new renderer ID cannot revive an
expired session. Onboarding uses a separate heartbeat and never holds an auth
lease. Manual lock and revoking auth transitions ignore presence and remain
immediate.

| Handler Class | Examples | Why Extension-Only |
| --- | --- | --- |
| Account/session reads and ordering | `getAccounts`, `reorderAccounts`, `getTabAccount`, `getSeedGroups`, `isWalletUnlocked`, `isApiKeyCached`, `tryRestoreSession`, `getPasswordType`, `getAutoLockTimeout` | Avoid exposing wallet/account/session state or allowing webpages to mutate wallet UI ordering. |
| Bundle access | `getBundleRanks` | The worker resolves selected addresses against stored accounts. Only local keys, hardware, deployed Base Bunkers and Base Safes with a live eligible owner count. A Safe uses its own stake. The result is a local feature gate and grants no signing authority. |
| Transaction/history UI | `getTxHistory`, `getTxHistoryPage`, `getTxHistoryItem`, `getTransactionCalldata`, `resolveHistoryNftMetadata`, `getTransactionNonce`, `prepareTransactionReplacement`, `getProcessingTxs`, `getFailedTxResult`, `checkPendingTxReceipt`, `cancelProcessingTx`, `splitBatchIntoIndividualTxs`, gas/simulation helpers including `simulateSafeAssetChanges` | Avoid letting content scripts inspect or alter local pending/history/status state. Nonce preview resolves only the account pinned to that pending request and does not reserve the nonce; replacement preparation accepts only a stored history ID/kind and reconstructs intent from the configured RPC; lazy detail reads operate only on a trusted stored row and configured RPC. Safe composite simulation is read-only and accepts only the reviewed calls plus exact public execution envelope from trusted wallet UI. |
| Residual-approval detection and cleanup | `detectResidualApprovals`, `addApprovalRevokeToTransactionBatch`, `appendApprovalRevokeToPendingBatch`, `appendApprovalRevokeToCrossDappBatch`, `appendApprovalRevokeToSafeProposal` | Prevent webpages from inspecting pending calls, rewriting requests, or manufacturing wallet-authored calls. Detection resolves only durable request IDs and uses the configured RPC under strict trace bounds. Mutation accepts only short-lived opaque evidence IDs, re-resolves the exact request fingerprint, constructs canonical `ERC20.approve(spender, 0)` calldata, and rechecks pinned source, wallet/chain capability, editability, duplicate/call limit, and storage claim. |
| Chat | `submitChatPrompt`, `getChatConversations`, `getChatConversation`, `createChatConversation`, `deleteChatConversation`, `addChatMessage`, `updateChatMessage` | Chat prompt submission uses the user's Bankr credentials/session and chat history is local user data. |
| Settings/cache | `setArcBrowser`, `getSidePanelMode`, `setSidePanelMode`, `getClearSigningEnabled`, `setClearSigningEnabled`, `INVALIDATE_CLEAR_SIGNING_CACHE` | These are extension UI preferences/cache controls, not dapp APIs. |
| Network settings | `ensureNetworksInfo`, `addNetwork`, `updateNetwork`, `setNetworkHidden`, `deleteNetwork`, `confirmAddChain` | Mutate provider-visible `networksInfo` / `chainName` and local saved-RPC history; keep service-worker-owned so webpages cannot alter RPC metadata or clobber user-added chains. |
| Safe discovery/import and request refresh | `probeSafeAddress`, `findSafesByOwner`, `importSafeAccount`, `getSafeAccounts`, `refreshSafeAccount`, `getSafeProposals`, `syncSafeRequests` | Safe authority snapshots and proposal records remain background-owned. Discovery/probing returns opaque, unguessable, 30-minute in-memory verification receipt IDs; import must bind those receipts to the exact address and requested chains. Review refresh accepts one current Safe account ID plus an optional previously imported chain ID and re-verifies the stored address directly through the configured RPC. Omitting the chain ID also checks only missing visible Safe-supported networks through the Transaction Service, but every hit requires exact onchain verification before merge and service failure cannot downgrade known snapshots. Expired, missing, mismatched, worker-lost, non-Safe account IDs, and unimported exact chain IDs fail closed. |

`getActiveAccount` initializes isolated wallet state. Only `getDappAccounts`
supplies the addresses exposed to the page. The wallet UI alone may call
`updateDappAccounts`. Home edits require a matching tab origin. Settings edits
require an existing exact-origin grant and its approval timestamp, even when
the site is closed. The worker validates selected IDs, compares the previous
list and any supplied approval timestamp under the permission lock, and cancels
pending requests for removed accounts. Injected transactions and signatures must
match an approved account at intake and retain that permission at confirmation.

### Transaction History Enrichment Handlers

`getSendRecipientReferences` is a read-only `wallet-ui` route behind the exact
trusted top-level document gate. It returns at most 1,500 local contact/history
address references after scanning at most 10,000 history rows; errors are
explicit, not an empty successful check. No secrets, signing capabilities,
provider exposure, network call or independent storage key is introduced.
The additive IndexedDB `sendRecipient` field is derived from explicit Send
transaction contents before calldata compaction, not from renderer-supplied
recipient labels or token Transfer logs. Only successful hash-bearing records
contribute; pending/failed/impersonator/cancel/batch/protocol entries do not.
Consistent local transfer/native snapshots provide conservative legacy read
backfill. History clearing, retention, account-history deletion and reset
remove these references with their parent records.

The lookalike acknowledgement is deliberately a Send-screen UX gate, including
the sponsored fallback. It is not a new background signing authorization and
does not gate dapp/WC/Safe/batch confirmation routes. It resets when the entered
or resolved recipient, sender, chain or local reference generation changes.
Unknown/failed reads remain visibly unavailable and disable Send until retried.

| Handler | Effect | Guard |
| --- | --- | --- |
| `backfillAssetChanges` | Extension UI asks the service worker to re-fetch a confirmed tx receipt and populate missing `assetChanges` on an existing history entry. Does not expose secrets or create transactions. | `wallet-ui` audience policy |
| `getTransactionCalldata` | Loads a trusted stored transaction, fetches its hash from the configured RPC, and returns calldata only after exact hash/from/to validation. | `wallet-ui` audience policy |
| `resolveHistoryNftMetadata` | Resolves one trusted stored NFT contract/token ID at its receipt block (latest fallback). Raw token URI remains background-only; the renderer receives only bounded sanitized display fields. | `wallet-ui` audience policy |

### Authentication Handlers

| Handler               | Notes                                                                    |
| --------------------- | ------------------------------------------------------------------------ |
| `unlockWallet`        | Tries master password first, then agent. Sets `passwordType` accordingly |
| `setAgentPassword`    | Requires a master session and explicit master password, then proves the unwrapped general key recovers every current credential/local account before adding the agent wrapper. |
| `removeAgentPassword` | Requires explicit master password verification and the same full general-vault recovery proof before deleting the agent wrapper. |
| `canSetupPasskeyUnlock` | Preflights cached-master-session setup so agent/expired sessions fail before platform credential creation. The current Settings UI uses explicit-password step-up instead. |
| `setupPasskeyUnlock` / `setupPasskeyUnlockWithPassword` | Requires master authorization, validates local keys plus every seed derivation, then atomically stores the V2 mnemonic vault and purpose-separated passkey wrappers. |
| `unlockWithPasskey`   | V2 unwraps both general and mnemonic keys; V1 unwraps only the general key for backward-compatible signing. Transactionally hydrates a master session without caching/storing the master password. |
| `removePasskeyUnlock` | Requires explicit master-password verification, proves the general master wrapper recovers every current Bankr/private-key secret with correct account bindings, and validates complete V2 mnemonic recovery before clearing the local passkey wrapper. V1/no-mnemonic wallets retain compatible removal after the general proof. |
| `verifyMasterPassword` | Verifies an explicitly entered master password without hydrating or mutating the active session. Used for sensitive Settings step-up flows. |

All mutating unlock/lock/factor/password/reset handlers and persisted-session
restoration run through `authTransition.ts`. The queue makes cache/storage
commits linearizable across simultaneously open extension views, including
agent-password creation versus master-password rotation. WebAuthn
preflight/status responses also carry a random per-service-worker ceremony
epoch; lock, password change, reset, factor removal, successful unlock, and
worker suspension rotate it so an older native prompt cannot commit after a
newer security action or service-worker restart.

Manual lock additionally runs through `auth/sessionTermination.ts`, which holds
the wallet-secret operation lock before rotating the epoch and clearing cached
keys. This prevents an in-flight seed/private-key mutation from observing a
vault key that disappears halfway through its commit; operations queued behind
the lock retain their earlier epoch and fail closed.
The persisted split capability is revoked local-key-first and both storage
operations are attempted independently. Lock succeeds when either half is
confirmed gone and fails visibly when neither deletion can be confirmed.

For the same expiry boundary, `addKeyToVault` checks the persisted master
wrapper before selecting its encryption format. Once a wallet is migrated,
absence of the cached vault key is a lock condition—not permission to fall back
to password-encrypted legacy storage.

`chrome.runtime.sendMessage()` is extension-wide, so sibling trusted extension
pages may observe internal messages even though only the service worker handles
the passkey command. The security boundary is therefore all packaged extension
pages—not content scripts or webpages. No passkey-derived material may be logged,
persisted, or forwarded outside that boundary.

### Pending Transaction Edit Handlers

`updatePendingTxRequestData` mutates a pending single transaction's calldata
before the user signs, for example when the confirmation UI edits an ERC-20
approve amount. It must stay classified as `wallet-ui` so a webpage
cannot silently alter a pending tx between display and signing. Background-
authored replacement requests reject this mutation because only their gas may
change during review.

`getTransactionNonce` is the adjacent read-only review helper. It stays
`wallet-ui` only, accepts a pending transaction ID rather than an arbitrary
address, re-resolves the exact pinned PK/seed/Ledger/Trezor account, verifies the
stored `from`, and previews the pending/cache nonce without advancing it. The
confirmation handlers accept an explicit nonce only as a non-negative safe
integer and only for native-gas PK/seed/Ledger/Trezor execution; Bankr, impersonator,
force-inclusion, and fee-token paths cannot silently consume the override.

`prepareTransactionReplacement` is also `wallet-ui` only. It accepts no
renderer-authored transaction fields, account, nonce, or fee values. Under a
serialized preparation lock it re-resolves the stored history row and exact
account, rejects Bankr/impersonator and fee-token/force-inclusion rows, fetches
the transaction plus receipt and latest account nonce from the configured RPC,
and validates hash, signer, chain, pending block state, bounded calldata,
recipient, quantities, and supported transaction type. Only the oldest pending
nonce may be replaced. Type-3/type-4 transactions fail closed rather than
dropping blob or authorization-list semantics. The resulting request is pinned
as `trustedInternal`; confirmation requires the exact stored nonce, native gas,
and fee caps at or above the background-computed replacement floor. Replacement
content cannot be edited or added to a cross-dapp batch. Type-1 or non-empty
access-list transactions also fail closed because the released transaction
shape cannot reproduce those semantics. Cancel is authored as an empty
zero-value self-transfer, while Speed Up preserves the RPC transaction intent.
Its origin, favicon, and prior function label are copied only as public display
metadata; the signable `to`/value/data/nonce/fee fields still come exclusively
from the configured-RPC transaction and background fee policy.

Local and Ledger history records persist the nonce actually handed to the
signer. Receipt reconciliation may use a strictly greater configured-RPC
`latest` account nonce as proof that a missing transaction hash was displaced;
ambiguous broadcasts and derived force-inclusion hashes remain excluded from
this shortcut. A mined replacement receipt may walk only its exact stored
predecessor ID/hash chain and terminalize matching pending rows as `dropped`.

### Dapp-Initiated Batch Handlers (`batchTxHandlers.ts`)

`batchTxHandlers.ts` is an implementation-free compatibility facade.
The pure ERC-7821 byte encoding, call-value normalization, contract-creation
rejection, and payload-bearing EOA self-call rejection live in
`batch/batchTxEncoding.ts`. That module has no Chrome storage, session, network, API,
or signing dependency, and its output is frozen byte-for-byte in direct tests.
Both the Bankr and private-key/seed-phrase paths still consume the same exported
function identity through the established `batchTxHandlers.ts` import path.
Pending-call UI mutations, rejection, and origin-scoped `wallet_getCallsStatus`
and `wallet_showCallsStatus` reads live in `batchRequestStatusHandlers.ts`.
This keeps status disclosure and pending-request mutation separate from all key
resolution and signing paths while preserving the original facade identities.
`batchRequestIntake.ts` owns the shared injected/WalletConnect queue boundary:
it pins the validated account, chain, origin, tab/frame or WC request metadata;
commits a non-actionable `intakeStatus: "validating"` pending request before
its bundle status or any network-backed atomic-delegate probe; revalidates the
transport authorization around both writes; and compensates either partial
record before publishing a failed acknowledgement. The early row exists only
to paint the real review surface. Signing/edit/split/move controls are disabled,
while terminal rejection remains available and safely wins a race with intake.
The pending storage call-mutation helpers refuse the row, and both Bankr and local
confirmation handlers fail closed until the final authorization/durability
checks atomically remove the marker. It has no credential or signing access.

Capability discovery, PK/seed credential resolution, and execution are separate
audit boundaries. `batchCapabilities.ts` refuses addresses other than the exact
connected account before any delegate probe. `batchLocalConfirmation.ts`
consumes the pinned request and selects the single, atomic-7702, or sequential
path. `batchLocalAuthorization.ts` then re-resolves that exact account and
performs origin/WalletConnect authorization as the final await before beginning
the RPC effect. `batchSingleExecution.ts`, `batchSequentialExecution.ts`, and
`batchAtomic7702Execution.ts` own their distinct sign/broadcast state machines;
`batchCompletionTracking.ts` owns later aggregate status mirroring without
access to keys or credentials.

These mutate `pendingBatchTxRequests` (dapp `wallet_sendCalls`) before the user signs. All are classified as `wallet-ui` in `background/messageAccessPolicy.ts`:

| Handler                        | Effect                                                                                                                                                 |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `removeCallFromPendingBatch`   | Drops a single call from the pending bundle's `params.calls`. If the last call is removed, falls through to a full reject (writes `batchTxResult` + sets `bundleStatuses` to OFFCHAIN_FAILURE). The user is the only party who can prune calls — a dapp must not be able to silently shrink its own (or another dapp's) bundle. |
| `updateCallInPendingBatch`     | Replaces one call's `data` field in the pending bundle (e.g. user edits an ERC-20 approve amount on a built-in CallCard). Validates hex format only — the user is responsible for the resulting calldata being semantically valid; the downstream confirmation re-simulates and re-estimates from the new bytes. Must stay extension-only so a content script cannot silently mutate another bundle's calls (e.g. swap a benign approve amount for `MAX_UINT256`) between display and signing. |
| `appendApprovalRevokeToPendingBatch` | Appends background-authored canonical `approve(spender, 0)` calls after every dapp-authored call. The route accepts only opaque evidence IDs bound to the exact pending bundle fingerprint, permits only pinned PK/seed requests with an existing WalletChan EIP-7702 atomic path, rejects stale/validating/claimed/duplicate/over-limit rows under the request lock, preserves source routing, and marks the request atomic-required. |

### Cross-Dapp Batch Handlers (`crossDappBatchHandlers.ts`)

These move pending tx requests in/out of a user-assembled batch and ship the batch via Bankr API or PK/SP EIP-7702 local signing. All are classified as `wallet-ui` in `background/messageAccessPolicy.ts` so a malicious dapp cannot reach into the user's pending tx queue:

The root handler is export-only; implementations live under
`crossDappBatch/`. `storage.ts` preserves the non-secret released schema,
`intake.ts` persists staging before source removal, and `lifecycle.ts` removes
unauthorized source groups before terminal publication. Confirmation acquires
its duplicate-submit lock before asynchronous reads, validates the persisted
account/from/chain lock, and delegates to separate Bankr or PK/seed signers.
Both signer paths acquire a reset-aware effect lease and perform final live
account, origin/WalletConnect, and synchronous epoch-commit checks immediately
before the irreversible network effect. `completion.ts` keeps transaction
result keys separate from source ERC-5792 bundle statuses and preserves one
atomic result for every sibling group.

| Handler                       | Effect                                                                                           |
| ----------------------------- | ------------------------------------------------------------------------------------------------ |
| `addToCrossDappBatch`         | Removes a `pendingTxRequest` and appends it to `crossDappBatch`. Dapp promise stays open.        |
| `addApprovalRevokeToTransactionBatch` | Atomically stages a pinned PK/seed single transaction followed by evidence-bound canonical cleanup calls, then removes the source pending row. The generated entries inherit source authority but own no dapp result route. |
| `addCallsToCrossDappBatch`    | Removes a `pendingBatchTxRequest` (dapp `wallet_sendCalls`), appends every call as a sibling entry sharing one `bundleId`. The dapp's `bundleStatuses` entry stays at PENDING. |
| `appendApprovalRevokeToCrossDappBatch` | Appends evidence-bound canonical cleanup calls after validated staged sources. Generated entries are linked to their parent transaction/bundle, excluded from result fan-out, and removed with the parent. |
| `removeFromCrossDappBatch`    | For `eth_sendTransaction` entries: writes rejection to `txResult:{txId}`. For `wallet_sendCalls` entries: removes ALL siblings from the same bundle and updates `bundleStatuses` to OFFCHAIN_FAILURE once. Clears the batch if empty. |
| `updateCallInCrossDappBatch`  | Replaces one entry's `tx.data` in the cross-dapp batch (e.g. user edits an ERC-20 approve amount on a built-in CallCard). Validates hex only; the originating dapp's promise stays open until the batch ships, so the dapp never sees the edited bytes until on-chain confirmation. Must stay extension-only for the same reason as the dapp-initiated variant. |
| `rejectCrossDappBatch`        | Writes rejection to every entry — `txResult:{txId}` for plain entries, deduped `bundleStatuses` updates for bundle entries. Clears the batch. |
| `confirmCrossDappBatch`       | Encodes via ERC-7821, ships via Bankr API or EIP-7702 local signing. PK/SP EIP-7702 keeps native value in the inner calls but signs the outer EOA self-call with `value: 0x0`; Bankr keeps the summed outer value. Plain `eth_sendTransaction` entries receive the shared tx hash immediately; `wallet_sendCalls` bundle entries stay PENDING until the shared receipt is terminal, then transition to CONFIRMED/REVERTED once per bundle. Accepts UI-provided gas estimates and must stay extension-only so a content script cannot choose gas or fake source-bundle completion. |

`addToCrossDappBatch`, `addCallsToCrossDappBatch`, and `confirmCrossDappBatch` must resolve the original pinned account (`accountId` / `accountAddress` / `accountType`) directly. Never bind a pending request to the current active account, especially when `wallet_sendCalls.params.from` is omitted or the user switches accounts while the request is open.

**Why these MUST stay extension-only**: a content script that could call any of these would be able to (a) silently move a user's pending requests into a batch they cannot easily inspect, (b) reject other dapps' pending requests by spelling out the right `txId`s or `bundleId`s, or (c) flip a victim dapp's bundle status to CONFIRMED without an actual onchain transaction, tricking the dapp into believing a payment landed. The `txId`s and `bundleId`s are not secret, but the right to act on them belongs to the popup only.

`handleConfirmCrossDappBatch` follows the centralized **session restoration pattern** for `getCachedApiKey()` (see [Handlers with Session Restoration](../implementation/sessions.md#native-session-restoration-and-wallet-surface-lease)), so it works after a service-worker restart for an unexpired finite passkey session or an explicit Never session.

### WalletConnect Handlers

WalletConnect lets dapps that do not discover WalletChan through ERC-6963 send requests through the WalletConnect relay instead of the injected provider. The relay itself is untrusted: every tx/signature request still becomes a normal pending request and must pass the same pinned-account confirmation flow as injected dapp requests.

| Handler | Effect | Guard |
| --- | --- | --- |
| `walletConnectGetSessions` | Extension UI reads active WalletConnect session summaries. No secrets; includes dapp metadata, approved chains, and approved accounts. | `wallet-ui` audience policy |
| `walletConnectPair` | Extension UI pairs with a `wc:` URI. The service worker auto-approves only for the current active signing account and visible chains. | `wallet-ui` audience policy |
| `walletConnectDisconnectSession` | Extension UI disconnects an active WalletConnect session by topic. | `wallet-ui` audience policy |
| `walletConnectSwitchChain` | Extension UI updates the shared WalletConnect active chain and emits `chainChanged` to active WC sessions that support the chain. | `wallet-ui` audience policy |

WalletConnect implementation lives in the `chrome/walletConnect/` audit domain,
not in `background.ts`. `client.ts` owns only SDK lifecycle/listeners;
`sessionProposal.ts` approves namespaces only for an active signing account;
`requestRouter.ts` claims and validates relay requests before dispatch;
`pendingRequests.ts`, `batchRequests.ts`, and `rpcRequests.ts` adapt requests to
the existing wallet boundaries. Approved accounts derive from the active
account at pairing time and its visible chains; Bankr accounts expose only
Bankr-supported chains.

Chainless `eip155` proposal namespaces are filled with that same visible chain set before approval, because some dapps request EVM methods without listing chains. If normalization still leaves no approvable namespace, the proposal is rejected rather than approved with an empty namespace. The rejection broadcast (`walletConnectProposalRejected`) contains only bounded/sanitized dapp metadata, capped requested chain IDs/methods, and known public chain metadata used to render the chain notice and prefill Add Chain; it contains no secrets or session request payloads. Unsafe peer URL/icon schemes and overlong metadata are discarded before storage or UI rendering.

`walletConnect/keepalive.ts` runs only while approved WalletConnect sessions exist. It sends periodic `*_batchFetchMessages` requests to the WalletConnect relay so the MV3 service worker stays awake and can receive relay requests without an open popup/sidepanel. The keepalive uses session topics and relay routing metadata only; it does not read cached passwords, API keys, private keys, seed phrases, or transaction payload secrets.

`walletConnect/client.ts` constructs every WalletConnect Core with
`telemetryEnabled: false`. WalletConnect SDK diagnostic telemetry and its
persistent telemetry client identifier must not be enabled in the extension;
pairing, session relay, and active-session keepalive requests are functional
transport traffic rather than product analytics.
The tracked pnpm patch for Core 2.23.9 guards both `EventClient.init()` and its
analytics sending boundary, since upstream INIT ignores the telemetry flag.
Disabled INIT never reads the client ID or sends Pulse analytics. The SDK's
existing local analytics-queue cleanup stays enabled; session/keychain storage
is not reset. Production-mode installed-artifact tests include an enabled
positive control so the SDK's test-environment bypass cannot mask a leak.

WalletConnect session methods are account-specific. Bankr, private-key, and
seed-phrase accounts retain the full supported EOA method set. Ledger and
Trezor sessions allow single transactions plus `personal_sign` and validated
EIP-712, but do not advertise or accept ERC-5792 or delegated-permission
methods. Verified
Safe sessions allow single transactions and ERC-5792 capability/batch/status
methods, while EOA-style signatures and delegated permissions remain excluded.
Impersonator accounts cannot approve a session. These proposal-time method
limits are repeated by request-time namespace and account-resolution checks.

For `eth_sendTransaction`, the WC request is converted to a `PendingTxRequest` with `accountId` / `accountAddress` / `accountType` pinned through `pinnedTxRequest()`. For `personal_sign` / typed-data signatures, the request is converted to a `PendingSignatureRequest` through `pinnedSignatureRequest()`. Confirm-time signing still routes through `txHandlers.ts`, so Bankr, private-key, and seed-phrase accounts keep their existing password/session-restoration behavior. View-only impersonator accounts cannot sign; their only send path is the separately reviewed per-RPC developer opt-in described under Network Metadata Handlers.

For ERC-5792 `wallet_sendCalls`, the WC request reuses `batchTxHandlers.ts` and is converted to a `PendingBatchTxRequest` with the account authorized in the WalletConnect session passed explicitly into the batch handler. The pending request and bundle status pin exact `{ topic, requestId, method }` transport metadata, and the bundle status is scoped to the WalletConnect peer metadata, so another WC peer cannot query, confirm, or open a bundle it did not create.

Batch acknowledgement is part of the authorization boundary. Injected intake
owns the batch's first-action claim before its first async permission read and
publishes a durable acknowledgement only after queue persistence. The injected
page waits without an age-based timer; WalletConnect awaits queue persistence
before reading the same acknowledgement. Queue persistence revalidates the
exact tab/origin or live WalletConnect topic before and after its storage
writes.

Security rules:

- `tx.from` and signature signer params must match the account authorized in the WalletConnect session.
- `wallet_sendCalls.params.from` and per-call `from` fields must match the account authorized in the WalletConnect session.
- `eth_sign` and deprecated `eth_signTypedData` v1 are rejected, matching the injected-provider path.
- `eth_signTypedData_v3` / `_v4` run the same EIP-712 validation and sanitization as injected requests, including raw ERC-7710 `Delegation` rejection.
- ERC-7715 requests (`wallet_getSupportedExecutionPermissions`, `wallet_getGrantedExecutionPermissions`, `wallet_requestExecutionPermissions`) route through the stable `erc7715PermissionHandlers.ts` facade. Method dispatch/intake, account-scoped queries, onchain status, revoke prompt creation, and master-only confirmation live together in the `chrome/erc7715/` audit domain. Permission requests preflight local-signer account type, request shape, permission/rule allowlists through the stable `erc7715/registry.ts` facade (`permissionTypes.ts` → `ruleValidation.ts` → `permissionValidation.ts`), relaxed EVM address validation plus checksum normalization from `erc7715/address.ts`, WalletChan-owned caveat derivation through the stable `erc7715/caveats.ts` facade (`caveatDefinitions.ts` → `caveatEncoding.ts` → `caveatBuilder.ts`), `from`/selected-account consistency, supported chain/RPC availability, and live EIP-7702 delegation to `EIP_7702_DEFAULT_DELEGATE`. Pure validation, normalization, and caveat encoding cannot import account/session/Chrome/RPC state; `preflightEligibility.ts` is the stateful orchestration boundary and `preflightRpc.ts` owns only bounded public-chain reads. Injected requests resolve the sender tab account with `getTabAccount(tabId)` before preflight/listing; WalletConnect requests resolve the session-authorized account. `erc7715/confirmation.ts` signs only WalletChan-constructed ERC-7710 typed data after user confirmation and requires a live master/password-or-biometric session; an agent session cannot issue the reusable capability even when the prompt was queued under master. The auth epoch and live master type are re-checked synchronously at one atomic local-storage commit that writes `erc7715PermissionGrants`, removes the pending prompt, and publishes its success result. That commit is the grant linearization point, preventing both post-commit false failures and duplicate approval retries.
- ERC-7715 caveat generation follows the deployed DeleGator v1.3.0 standard shapes: native-token grants include `ExactCalldataEnforcer(0x)`, ERC-20 grants include `ValueLteEnforcer(0)`, standard grants include `NonceEnforcer(currentNonce)`, allowance grants use the relevant periodic enforcer with `periodDuration = uint256.max`, and the EIP-712 `Caveat` type signs only `enforcer` and `terms` while ABI context/revoke encoding retains `args`. Dapps cannot supply arbitrary caveat enforcer addresses through ERC-7715.
- If the user edits a request in the confirmation UI, `lib/erc7715PermissionEditing.ts` keeps fixed identity fields immutable (chain, account, delegate, permission type, token, adjustment policy). `permission.isAdjustmentAllowed` gates amount, periodic frequency, start time, stream rate / initial allowance / max allowance edits; streams still require expiry and `maxAmount > initialAmount`. Non-stream expiry can be added, removed, extended, or shortened even when permission terms are locked, matching WalletChan's confirmation behavior. Token-approval-revocation method flags remain immutable and only the required expiry can be adjusted. Confirmation then re-runs ERC-7715 preflight and recomputes caveats from the edited request before signing.
- The registry rejects ambiguous extras, unbounded non-stream amounts, periodic durations over ten years, streams without expiry, stream max caps that do not exceed initial allowance, token approval revocation without an expiry, token approval revocation without at least one enabled method, broad `permit2InvalidateNonces` revocation, malformed token addresses, expired/duplicate expiry rules, invalid start times, start times after expiry, and oversized/ambiguous justification metadata. Missing non-revocation `startTime` values are normalized to the preflight timestamp. Permit2 revocation primitives additionally require a WalletChan built-in chain with live code at the canonical Permit2 address on the configured RPC. `permission.justification` is display-only and normalized out of `permission.data` before caveat derivation.
- While a `wallet_requestExecutionPermissions` request is active, the injected provider, background router, and WalletConnect router block additional external dapp transaction/signature/batch/RPC proxy/capabilities/status/watch/add-chain/execution-permission requests with the standard in-process error. The background/WC block is backed by every valid row in `pendingErc7715PermissionRequests`, not only process memory, so it survives MV3 service-worker restarts and fails closed until storage-backed lock state is loaded.
- The ERC-7715 enqueue path must synchronize `erc7715/requestLock.ts` from the saved pending-request list before releasing the in-memory request lock. Do not rely only on `chrome.storage.onChanged`; that event can arrive after the handler returns and briefly reopen external request processing.
- ERC-7715 approval/rejection/explicit-invalidation results are delivered through `erc7715PermissionResult:{id}` instead of long-lived `sendMessage` channels. Injected dapps create the request id in `inject.ts` and wait on that storage key without an age timer; WalletConnect stores kind `erc7715Permission` in `walletConnectPendingRequests`, commits the first terminal response before relay delivery, and replays only that result after relay/MV3 recovery.
- ERC-7715 grant management uses extension-only messages (`getErc7715PermissionGrantsForAccount`, `initiateErc7715PermissionRevoke`). They must not be forwarded from content scripts because grant records contain reusable signed delegation context. Active grant reads check `eth_getCode(account)`, `disabledDelegations(hash)`, and stored `NonceEnforcer` terms through the configured chain RPC, then locally mark grants revoked before returning them to Account Settings or dapps if the EOA is no longer delegated to WalletChan's default DeleGator, the delegation hash is disabled, or the nonce was invalidated. Any onchain status read failure fails closed. Onchain revoke validates account/grant ownership, canonical DelegationManager consistency, and the stored delegator before checking onchain status and queueing `disableDelegation(delegation)` through the normal transaction confirmation path; the pending tx carries only public display metadata plus `grantId`, while the reusable delegation context stays in the extension-only grant store. The receipt poller marks the grant locally revoked only after a successful receipt.
- WalletConnect ERC-7715 grants are scoped by session topic (`walletconnect:<topic>`), not self-reported peer URL. Peer URL/name/icon metadata is display-only and may be untrusted.
- Only a small allowlist of read-only RPC methods is proxied to the user's configured RPC URL. Raw transaction submission and debugging methods are not proxied, and privileged RPC fetches use `redirect: "error"` so an allowed endpoint cannot redirect onto private/loopback infrastructure.
- `walletConnectPendingRequests` contains only public request routing/JSON-RPC response metadata, never wallet secrets. Each remote `(topic, requestId)` is atomically claimed before any queue entry is created, preventing relay replays from signing/broadcasting twice. A terminal `txResult:{id}`, `sigResult:{id}`, `erc7715PermissionResult:{id}`, or immediate `wallet_sendCalls` bundle id is persisted before relay delivery; the route is cleared only after delivery succeeds or WalletKit confirms session termination. Manual disconnect gates and terminalizes the session's pending approvals before SDK disconnect, but retains any undelivered outbox entry until disconnect succeeds; remote `session_delete` performs the same cleanup at the confirmed termination boundary.
- `walletConnectChainId` contains only non-secret UI/session state. It is scoped to WalletConnect and does not overwrite injected-provider per-tab chain state.

### EIP-7702 Delegation Handlers (`delegation/`)

These are UI-only Smart Account management messages classified as `wallet-ui`:

| Handler | Effect |
| --- | --- |
| `getDelegationStatus` / `probeDelegateContract` | Reads onchain delegation and probes ERC-7821 support. Kept extension-only to avoid leaking account delegation state and custom-chain probing to webpages. |
| `initiateSetDelegation` / `initiateRevokeDelegation` | Enqueues a type-4 pending tx request that the user confirms through the normal transaction confirmation flow. Must stay extension-only so a webpage cannot queue smart-account Set/Revoke prompts. A custom/non-default Set requires a live master session both when queued and immediately before raw broadcast; canonical-default authorization remains routine agent-capable signing, and revocation remains agent-capable because it reduces authority. |

`delegationHandlers.ts`, `delegationStorage.ts`, and
`delegatedAuthorityPolicy.ts` are effect-free compatibility facades. The
implementation is split into status/probe, Set/Revoke intake, pure request
construction, durable queueing, authority policy, and storage modules so each
boundary can be audited independently. Custom Set requests capture the exact
master auth epoch before their ERC-7821 re-probe; queue persistence rechecks it
inside the wallet-secret operation lock and stores it on the pending request
before any UI notification. Canonical-default Set and revocation deliberately
omit that epoch because they are routine/reducing authority operations.

`setCustomDelegate` / `removeCustomDelegate` are `delegation/storage.ts`
helpers used
only by receipt reconciliation. They are deliberately not runtime message
routes: `customDelegates` is a UI mirror, and extension pages do not need a
general-purpose way to overwrite it.

Set/Revoke storage reconciliation must read `eth_getCode(EOA)` after any terminal receipt. Do not infer delegation state only from `receipt.status`: EIP-7702 authorization processing occurs before normal execution, so execution can revert while the EOA delegation still changed. If the `eth_getCode` read itself fails, leave the mirror unchanged; an RPC failure is not evidence that the EOA is undelegated.

### ERC-20 fee payment (`feePayment/`)

Token fee payment is an extension-only confirmation capability, never a new
provider signing method. `getFeePaymentOptions` and `prepareFeePaymentQuote`
are wallet-UI messages. Normal transaction/batch/Safe execution claims remain
their sole terminal decisions; cross-dapp confirmation uses its existing
active-batch claim, and the in-wallet Swap route uses the same one-shot
quote boundary under a reset-aware internal-operation claim. Quotes live only in service-worker memory
for 45 seconds and bind request family/id, exact calls, account identity,
chain, EntryPoint nonce, delegation state, paymaster, and bounded maximum. Safe
quotes bind the proposal ID, selected private-key/seed executor, proposal chain,
and exact outer `execTransaction` call. Switching executors clears the renderer
quote, and the background independently resolves the submitted executor ID.
They are consumed once before pending request removal; a missing/restarted
worker, edited call, account switch, nonce race, allowance change, or delegate
change leaves the review retryable and requires a fresh quote.

The `crossDappBatch` quote family resolves the active durable batch in the
background and binds its creation-derived request ID, pinned account/address,
chain, and exact ordered calls. The renderer cannot provide replacement calls.
Before broadcast, every distinct injected/WalletConnect source authority is
revalidated and synchronously committed. Restart recovery persists only
bounded public transaction IDs and ERC-5792 bundle IDs beside the deterministic
UserOperation hash; wallet-generated cleanup entries are excluded. The real
transaction hash is released to source dapps only after the matching onchain
EntryPoint event is independently verified.

Internal Swap quote input is accepted only from the trusted wallet UI and is
bounded to 50 calls, positive safe-integer chain IDs, exact 20-byte destinations,
even-length calldata, and hex quantities. The quote family is `internalSwap`,
separate from provider request families. Execution re-resolves the pinned
account ID/address, requires every reviewed transaction to retain that `from`
and chain, and consumes a matching request ID/account/call fingerprint before
any credential is used. PK/seed and already-delegated Bankr accounts reuse the
atomic fee-payment batch signer; Ledger, impersonator, and Safe accounts cannot
enter this internal Swap token-payment path.

New transaction history retains only the public fee-token contract and settled
base-unit charge. Symbol, decimals, logo, price, quote maximum, and paymaster are
not duplicated per row. The paymaster used for receipt classification comes
from the exact verified onchain `UserOperationEvent`; the fee token and exact
charge come from that paymaster's matching `UserOperationSponsored` event.
Classification removes only a matching treasury debit or charge/refund pair.
If that match cannot be proven, the transfer remains visible and no fee amount
is invented. The bundler's native outer cost is never treated as an account debit.

The confirmation renderer bounds option discovery to 10 seconds and quote
preparation to 30 seconds. Timeout invalidates late callbacks and enters an
explicit-retry error state; it never creates an automatic retry loop or silently
falls back to native payment. Quote expiry invalidates Confirm and requires an
explicit Retry instead of starting a background refresh. Switching to native
invalidates the pending renderer request. Background proxy calls retain their
own transport deadlines. The confirmation parent is the sole owner of a
completed quote. The selector never clears that quote on mount/rerender, and a
per-request attempt guard stays set before loading begins, so callback ordering
cannot expose a false idle state that re-enters `prepareFeePaymentQuote`.

Fresh local accounts use Pimlico's documented dummy 7702 authorization plus
an exact sender-only code state override during estimation. The proxy accepts
that override only for `eth_estimateUserOperationGas`, only when `eip7702Auth`
is present, and only when its sole field is WalletChan's immutable
`0xef0100 || officialDelegate` designator; submission never accepts an override.
The real authorization is created after final Confirm,
targets only `EIP_7702_DEFAULT_DELEGATE`, uses the current EOA nonce, and is
submitted only inside the exact signed UserOperation. A different/unknown
onchain delegate fails closed. Bankr may sign the exact UserOperation through
its recovered-signer-verified typed-data endpoint only when the official
delegate is already active; it cannot perform first-use authorization.

The submitted approval is absent when current allowance covers the maximum or
is exactly `approve(quotedPaymaster, maximumTokenCost)` inside the atomic
operation. `uint256.max` exists only in an unsigned estimation envelope. Final
envelope construction uses paymaster stub data for the last gas estimation,
then requests and applies signed paymaster data as the terminal mutation before
the account signature. If the final response omits its optional paymaster gas
limits, the previously estimated limits are retained; they must never be
zeroed merely because the optional fields are absent. Estimating or replacing gas fields after that point
would invalidate Pimlico's paymaster authorization and is forbidden. Final
pre-sign checks re-read account, request authority, EntryPoint/EOA nonce,
delegate, allowance, and selected-token balance. Each catalog token has an
absolute base-unit safety ceiling (100 units for stablecoins; one unit for the
currently enabled non-stable assets), and
force inclusion cannot combine with token payment. There is no native fallback
after token selection.

The public website proxy owns the Pimlico key. It is policy-constrained; read
and simulation calls are rate-limited public operations, while submission is
authenticated by the recovered sender signature. It method/chain/token/EntryPoint
allowlists every envelope, bounds request/response/time/rate, pins every exact
chain/token address pair from the reviewed catalog, and cryptographically verifies the exact WalletChan sender
signature before forwarding `eth_sendUserOperation`. Any attached 7702 tuple
must target the official delegate on the route chain with fixed-width `r/s`
and valid parity, and its signer must recover to the UserOperation sender.
Safe4337Module submissions use a separate 77-byte signature verifier: zero
validAfter, expiry within five minutes, recovered SafeOp signer matching the
sole current owner, threshold one, canonical Safe 1.4.1 proxy/singleton, and
pinned module bytecode enabled with the expected fallback handler. Authority
reads share one block and use trusted chain RPC defaults; any failed read or
check rejects submission. The existing 65-byte EOA path remains unchanged.
Safe estimation can override only the sender balance to the exact fixed preview
value; code/storage overrides and all submission overrides remain forbidden.
The existing per-IP send rate limit applies before expensive signature/RPC
verification, including rejected signatures.
Immediately before broadcast, WalletChan persists only the locally computed
EntryPoint v0.7 operation hash and public recovery routing. A definite provider
rejection removes the record; a transport/5xx/malformed or hash-mismatched
response remains outcome-unknown and is never blindly retried. Finality
requires an independently fetched chain receipt containing the matching
EntryPoint `UserOperationEvent` for the exact hash and sender; a bundler receipt
alone cannot terminalize Activity, a Safe provider result, or ERC-5792 status.
For Safe execution, the UserOperation hash is durable duplicate-submit evidence
but is never returned as the dapp's transaction hash; only the independently
verified outer onchain hash is released. Calldata, signatures,
authorizations, quotes, paymaster data, and credentials are never written to
`pendingUserOperations`.

The `customDelegates` mirror keeps its released nested record shape. All
read-modify-write mutations are linearized under `local:customDelegates` so
concurrent receipt reconciliation or account cleanup cannot drop another
account/chain update. Runtime execution still trusts onchain code and the
default-delegate registry, never this UI mirror.

### Token Metadata Handlers

`resolveTokenMetadata` and `lookupCustomToken` are gated by
the `wallet-ui` audience because they can include user-added custom-token
metadata from `customTokens`. `addCustomToken`, `updateCustomToken`, and
`removeCustomToken` are also extension-only so webpages cannot mutate the user's
manual token list. Content scripts may still call the narrower `fetchTokenInfo`
/ `fetchTokenLogo` helpers; those return public chain/token-list metadata only
and do not expose watched-asset custom-token records.

The stable root token modules are export-only facades over `chrome/tokens/`.
`customTokenStorage.ts` is the sole owner of the unchanged `customTokens` array
and its serialized read-modify-write lock. `tokenMetadata.ts` keeps custom-token
lookup opt-out explicit so the public logo route cannot expose watched-asset
metadata. NFT URI parsing and image-source sanitization are pure in
`nftMetadataPolicy.ts`; only `nftMetadata.ts` may fetch, and it revalidates each
manual redirect against the public-HTTPS policy, omits credentials/referrers,
times out after five seconds, and streams at most 256 KiB. SVG/HTML never
becomes a renderer image source. Calldata discovery is capped at 64 unique
ABI-padded addresses; failed Multicall3 preflight returns only that already
bounded list and never expands authority or performs a transaction.

### Network Metadata Handlers

`networksInfo` mutations are routed through the service-worker-owned network
domain and classified as `wallet-ui`. Settings changes use
`network/networkMutations.ts`; confirmed EIP-3085 changes use
`network/dappNetworkApproval.ts`. Popup/sidepanel pages mirror
`chrome.storage.sync.networksInfo` through `NetworksContext`; they must not
write full local snapshots back to storage. This prevents a stale long-lived
sidepanel from deleting a chain that was added by a dapp confirmation in the
background.

Built-in explorer overrides use the same validated public-HTTPS or local
HTTP(S), credential-free URL policy as custom explorers. RPC-only updates
preserve the override; an explicit blank explorer restores the registry default.

Each entry's required `rpcUrl` remains the only RPC endpoint used at runtime.
`chrome.storage.local.networkRpcUrls` is separate Settings-only history keyed
by decimal chain ID. The service worker validates every member with the same
scheme, credential, private-network, length, and trusted-origin rules,
deduplicates the list, rejects more than ten endpoints, and limits optional
display names to 64 characters before storage. An optional exact-boolean
`allowImpersonatedTransactions` flag grants only the selected endpoint the
ability to receive reviewed view-only transactions through
`eth_sendTransaction`; malformed/truthy non-booleans decode disabled. Released string-array records
remain read-compatible and are converted to `{ url, name? }` objects only on a
later successful save. Provider icons use Chromium's local favicon cache for
an already-filtered public provider hostname or an existing letter fallback.
RPC paths, query strings, credentials and endpoint details are never sent to
an external favicon service.
Selecting a saved endpoint does not bypass chain-ID probing. Built-in-chain
selection/add/edit/remove actions promote the chosen endpoint immediately only
after the renderer probe and existing service-worker `updateNetwork` validation
succeed; the explicit warning override still uses that same route. Editing an
inactive saved endpoint changes history only. Custom-chain endpoint changes stay
staged until the full form is saved. A custom chain-ID change is duplicate-checked
and re-keys its bounded RPC history inside the same locked service-worker
mutation. Missing history resolves to the active endpoint and requires no eager
migration.

An add-chain request for an already-visible chain remains a content-bridge
no-op success. A matching hidden chain must enter the durable confirmation flow.
On approval, `dappNetworkApproval.ts` revalidates the endpoint against the
request origin, re-resolves the chain ID under `sync:networksInfo`, preserves
WalletChan-owned identity/capability metadata, moves the previous active RPC
into bounded local history, promotes the approved RPC, and clears `hidden`.
Existing-chain promotion is pinned to the original pending request chain ID,
so editing or forging the confirmation payload cannot replace another known
chain's RPC. Rejection performs no network or RPC-history mutation. Bankr may
unhide the chain but cannot switch to a chain outside its supported allowlist.

The impersonated-transaction path remains a trusted-UI confirmation route and
never signs. Send and built-in Swap may stage the same review UI for a
view-only account. Single requests remain reject-only and Swap confirmation
remains disabled unless the exact selected endpoint is opted in. Before an
irreversible RPC call, the background revalidates the pinned account
ID/address/type, current chain RPC, and exact selected endpoint flag under the
network mutation lock; dapp and WalletConnect requests additionally revalidate
their request authorization. Built-in multi-leg swaps submit reviewed legs
sequentially and stop the unsent tail after any definite or ambiguous failure.
The flag does not authorize provider-specific admin methods, signature
requests, ERC-5792/cross-dapp batches, fee-token gas, or delegated authority.
RPCs must be configured separately to unlock/impersonate the `from` address. A
missing RPC response is treated as ambiguous and prevents later swap legs from
being sent.
The same exact selected-endpoint opt-in permits connected sites and
WalletConnect peers to use the existing bounded read-only RPC allowlist against
that configured private endpoint, so transaction preflight such as
`eth_estimateGas` works on a local fork. It does not admit another URL or enable
submission, signing, debug/admin, or stateful filter methods through the proxy.
