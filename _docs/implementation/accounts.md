# Account management and hardware signers

## Add-account seed entry points

Add account lists saved seed-group summaries and + Add actions above the
new-account cards. Selecting Seed phrase opens the existing create/import
chooser directly, including when groups already exist. Back from setup or
derivation returns to Add account. Only public group metadata is listed;
existing mnemonic access checks run before opening either seed workflow and
again before derivation or seed persistence. Signing-only legacy biometrics
still lead to the upgrade notice. Background master authorization, auth-epoch
checks, and secret-operation locks remain authoritative; no secret storage,
message type, signing path, or reveal permission changes.

## Gas Tank funding, refills, recovery and withdrawals

Each seed supports multiple indexed Gas Tanks. Browsing selects the tank for management.
Refills require one explicit local assignment per EVM address across chains.
Seed accounts, imported keys and hardware wallets use their assigned tank even
when viewing another. Names, permissions and refill preferences are local.
First top up creates a phrase when none exists, uses a sole phrase directly, or
offers a choice for an empty tank with no activity. Backup reminders never block use.
Home and Settings → Gas Tank share creation, renaming and account access.
Switching the viewed tank leaves funds and permissions unchanged. Unassigned
senders see a consent drawer before their first refill quote. Cancel preserves
the prior payment method. Moving a member requires explicit confirmation. Each derived
address has its own balance and recent activity. Restoring the same phrase recovers
the address and funds. History is local and subject to normal retention. Base may be hidden in Networks.

Top up and Withdraw default to the first eligible member in wallet order, or
start unselected. Non-member addresses get a linkability warning. Only explicit
consent adds or moves a member. A non-member swap or bridge needs Continue
before the provider sees both endpoints.

The funding account can differ from the active account. Changing
the payer or asset keeps the same Gas Tank destination. Base USDC goes
directly to the tank. Other supported assets require swap or bridge review.
Bridge top-ups follow the regular Socket route order. The worker verifies
the tank’s Base USDC receipt before reporting delivery. The source and tank addresses
can be publicly linked.

For ordinary single transactions Ledger, Keycard Shell, Trezor and GridPlus
sign on the device before the refill. Keep the signing surface open through
approval. Once the request enters Activity, the device can disconnect.
The worker rechecks nonce, fees and authorization after delivery and
broadcasts the exact approved bytes. Locking the wallet keeps the signed request
available until its original deadline. A browser restart discards the approval.
After delivery, a failed RPC read or lagging balance or nonce triggers another
check within that deadline. The worker never replays the refill. A failed
queue handoff removes the unsent Activity row so the prompt can be retried.

Local seed and imported-key accounts can select Gas Tank on supported mainnets for
ordinary transactions, WalletConnect sends, swaps, bridges and single or
atomic wallet_sendCalls. Review separate calls individually using Split.
A cross-dapp batch uses one refill and shares its atomic transaction hash
with every source. Sequential swaps and bridges also use one refill. Each
step waits for the previous receipt. If a later step fails or expires,
completed steps, including token approvals, remain onchain. Retry opens a
fresh review. Local swap reviews expire after 90 seconds or earlier if the
route expires first. Clearing Activity preserves active refills and their
prerequisite transactions until the worker releases the job.
The $0.50, $1 and custom USD preferences are minimums. An explicit selection refills
even if the sender has gas. Higher maximum gas shortfalls round up to cents
and appear before confirmation. Refill quotes last up to 60 seconds, subject
to provider and route deadlines. The tank funds the original sender. The original account still signs the
transaction. The worker can finish after the popup closes. A new browser
session requires a fresh transaction request. Base swaps use an exact
Permit2 approval and reserve up to $0.05 for Base gas in addition to the
Relay quote. The combined fee limit is $0.10.

The withdrawal form sends native USDC on Base and pays the network fee
in USDC through Pimlico. Max reserves the maximum quoted charge, so a
smaller actual fee can leave USDC behind. The first withdrawal or Base refill from an
undelegated tank authorizes the official WalletChan delegate on Base.
This persists independently of the selected ordinary account.

To recover independently, use an offline BIP39/BIP32 tool supporting custom
Ethereum paths. Use the original 12 words, empty BIP39 passphrase and exact
path `m/44'/60'/1195463508'/1'/index'` (all hardened). For the first tank this
is `HDNodeWallet.fromPhrase(phrase, "", "m/44'/60'/1195463508'/1'/0'").address`.
Check native USDC on Base. The worker supports explicit recovery by index
and discovery in pages of up to ten independent balance reads. Discovery skips
empty addresses and never switches the active tank. Ordinary transfers from an
independently recovered wallet require Base ETH. Keep the phrase offline.

## Account Types

### Send entry selection

- The homepage Send quick action opens with Ethereum mainnet (`chainId: 1`)
  and its native ETH token, independent of the homepage's current chain state.
- Sending from an Assets row preserves that row's exact token and chain.
- The initial native placeholder is refreshed from the shared portfolio token
  catalog after load so current balance, price, and metadata replace its
  zero-value bootstrap fields without changing the selected asset identity.
- For native assets, Send's MAX action and 100% slider reserve gas before
  filling the input. The renderer reuses the trusted-wallet gas estimator,
  prices its already-buffered gas limit at the highest available fee tier,
  adds 10% fee headroom, and subtracts the result with bigint precision. The
  estimate refreshes for the resolved recipient or calldata; ERC-20 MAX remains
  the full token balance.

The following examples can coexist in a wallet. Hardware-specific behavior is described below.

| Feature               | Private Key Account                 | Seed Phrase Account                   | Ledger Account                         | Impersonator Account                 | Safe Account                              | Bankr API Account          |
| --------------------- | ----------------------------------- | ------------------------------------- | -------------------------------------- | ------------------------------------ | ----------------------------------------- | -------------------------- |
| Transaction Execution | Local signing + RPC broadcast       | Local signing + RPC broadcast         | Device signing + RPC broadcast         | Fork RPC only, per-endpoint opt-in   | Proposal, owner quorum, then execution    | Via Bankr API              |
| Message Signing       | ✅ Full support                     | ✅ Full support                       | ✅ Personal sign + EIP-712             | ❌ Disabled (view-only)              | ❌ Disabled                              | ✅ Via API (`/wallet/sign`) |
| Privacy Pools         | ✅ Shield/Unshield/public exit       | ✅ Shield/Unshield/public exit         | ✅ Device-signed single transactions   | ❌ Disabled (view-only)              | ❌ Disabled                              | ✅ Mainnet mutations        |
| Key Storage           | Private key encrypted locally       | Mnemonic + derived keys encrypted     | Keys remain on device; public metadata only | No secrets stored               | No Safe secret; verified public metadata | API key encrypted locally  |
| Setup                 | Private key import or generate      | 12-word BIP39 import or generate      | Chrome WebHID pairing + address scan   | Address only                         | Discover or import an existing Safe       | API key + wallet address   |
| Use Case              | Agent wallets, bots, standard usage | HD wallets, multiple derived accounts | Hardware-backed daily signing          | Viewing portfolio/dApps              | Shared-control multisig workflows         | Optional remote signing    |

### Keycard Shell over QR

Chromium supports air-gapped Ethereum import during onboarding and Add account.
Scan the Ethereum account export. Hover over an address or copy it to compare
the full address and path with Shell. The picker derives standard `/0/i` children or `/i` for the
explicit Ledger Legacy wildcard. The private account channel carries
`addKeycardShellAccounts` to the worker after master initialization.
See [storage](../STORAGE.md#keycard-shell).

The shared hardware confirmation handlers dispatch to the Shell exchange for
personal messages, EIP-712, legacy and EIP-1559 transactions. Scan the displayed
request with Shell, review on the device, then scan its signature with the
computer camera. Cancelling on Shell alone cannot notify WalletChan. Use Cancel
in the signing tab as well. Sequential calls require separate approvals.
Raw signing, delegation, batches, token gas and sponsored transfers are disabled.
Firefox import and signing are gated pending camera and lifecycle checks.

See [the host and browser tests](../../apps/extension/scripts/keycard-shell/README.md)
and [signature checks](../security/signatures.md#keycard-shell).

### Ledger Architecture

- **Shared hardware presentation:** provider-neutral local-logo, avatar,
  device-panel, derivation-picker, hardware-wait-status, and full-tab setup
  shell components live under `components/HardwareWallet/`. The Ledger domain
  supplies its existing local assets, copy, path choices, and state through
  thin provider adapters, preserving the established public imports and
  behavior. Transport, storage, signing, and message policy remain outside the
  shared renderer domain. `AddHardwareWalletFlow.tsx` owns provider-independent
  address paging, duplicate state, selection, loading, errors, and sticky
  actions; `components/Ledger/ledgerFlowAdapter.ts` retains the explicit WebHID
  gesture and every Ledger Chrome message.
- **Browser boundary:** Ledger setup and signing require Chromium with WebHID
  and `chrome.offscreen` (Chrome 124+). Firefox keeps all non-Ledger wallet
  behavior but does not advertise Ledger setup.
- **Setup surface:** selecting Ledger from a popup or side panel opens the
  dedicated `index.html?route=add-ledger` full-tab route. A side-panel launcher
  closes through the shared side-panel control after the tab opens. The route
  persists across unlock and takes priority over normal pending-request startup
  routing.
- **First-account onboarding:** Chromium onboarding already runs in a full
  extension tab, so Ledger appears after View-only in the initial account list.
  The shared Ledger flow pairs and scans there, retains only selected public
  device/path metadata in renderer state, then defers `addLedgerAccounts` until
  the master credential has been initialized inside the rollback-safe
  onboarding transaction. Unsupported browsers do not advertise the option.
- **Permission gesture:** the full-tab `components/Ledger/AddLedgerFlow.tsx`
  calls `navigator.hid.requestDevice()` only from the Connect button's user
  gesture. Popup and side-panel contexts never request WebHID permission.
- **Transport isolation:** `chrome/hardware/offscreenManager.ts` lazily creates
  the shared hardware `offscreen.html` and accounts for concurrent provider
  requests; `src/offscreen/ledgerSigner.ts` owns the Ledger SDK and WebHID
  session. Its message listener authorizes the exact extension ID and
  service-worker script URL before dispatch, rejecting UI/content-script and
  URL-lookalike senders. The document closes 30 seconds after the final
  hardware request.
- **Device binding:** the stable device identity is the lowercase address at
  `m/44'/60'/0'/0/0`. Every scan/sign session re-derives and checks it before
  using the connected device.
- **Persistence:** Ledger accounts extend public `accounts` metadata with
  `deviceId`, `hdPath`, and `hdIndex`. `ledgerDevices` stores only public label,
  model, and creation metadata; no hardware secret enters extension storage.
  Account/device persistence is the import commit boundary; active-account
  selection is best-effort after commit and cannot turn a successful import
  into a false failure.
- **Authority:** adding Ledger accounts requires a live master session. Signing
  works under master or agent sessions and retains the normal pinned-account,
  origin/WalletConnect, reset lease, signer-recovery, history, and receipt gates.
- **Privacy Pools:** Ledger is an eligible Shield source and receiver-paid
  Unshield/public-exit signer. Its single-transaction confirmation additionally
  revalidates the encrypted privacy intent before the hardware prompt, begins
  the privacy lifecycle only at the final pre-broadcast boundary, and records
  the submitted hash after broadcast. Public exit is one Ledger transaction per
  commitment because the atomic batch path remains excluded.
- **Safe:** Ledger addresses participate in owner discovery and Safe capability
  derivation. Owner approval builds the same chain-bound SafeTx EIP-712 payload
  as Bankr/local owners, then delegates device signing and recovered-address
  verification to `ledger/signing.ts`. At quorum, a Ledger account may also pay
  native gas for the outer `execTransaction` through the existing
  sign-once/broadcast path. The Safe proposal claim, live authority checks,
  exact-envelope simulation, durable signed bytes, receipt reconciliation, and
  Activity publication remain owned by the Safe domain. Ledger does not enter
  Safe token-gas execution because that route requires EIP-7702.
- **Hardware-wait boundary:** transaction and signature rows remain pending
  while the Ledger device is waiting for approval, so the request review stays
  mounted. The UI shows a Ledger action banner with the branded black logo tile
  and dark trailing spinner, changes the primary action to a dark three-dot `Waiting`
  state, and keeps the broadcast-only submitting banner hidden. Approval, gas,
  queue, rejection, and warning-override controls are locked, while Back remains
  available and only navigates away from the still-active request. The background
  first-action claim independently rejects competing edits or terminal actions.
  A transaction moves into processing history only
  after the recovered hardware signature reaches the final pre-broadcast
  callback; a message request is removed only after final authorization passes.
  Safe device/preparation failures therefore leave the request available for a
  deliberate retry instead of creating a failed Activity row. Safe approval
  and execution reuse the same Ledger status treatment and lock their mutable
  decision controls during the hardware prompt. Device approval
  is bounded to ten minutes while the separate device-discovery deadline
  remains eight seconds.
- **Force inclusion:** Ledger, GridPlus and Trezor use the shared single OP Stack and Arbitrum
  processors through a transaction-only raw signer. Arbitrum needs a child
  transaction approval followed by the parent Inbox approval; its later
  `forceInclusion` action uses the same hardware adapter. Device interaction
  occurs outside the wallet-secret lock. The adapter pins auth epoch, account,
  address, device, path, and cancellation state and rechecks them after signing
  and at the final locked broadcast boundary. Initial pending state/history
  crosses the boundary only after the parent approval; pre-send device failures
  remain retryable. Parent hashes are persisted before broadcast and unknown
  outcomes remain recoverable without a second signing attempt.
- **Initial exclusions:** Ledger fails closed for ERC-5792/cross-dapp batches
  (including multi-commitment Privacy Pools public exits),
  EIP-7702/ERC-7715 authority, ERC-4337 token-funded gas (including addresses
  already delegated to WalletChan), batch force inclusion, and sponsored transfers.
  Built-in swaps and bridges use the normal hardware signer once per reviewed leg.

Wallet-UI messages `ledgerConnect`, `ledgerScan`, `ledgerCancel`,
`addLedgerAccounts`, and `getLedgerDevices` are handled by
`background/ledgerRouter.ts`. A pinned Ledger transaction confirms through
`confirmTransactionAsyncLedger`; Ledger signatures branch inside the existing
trusted `confirmSignatureRequest` route.

### Trezor Architecture

- **Browser and dependency boundary:** Trezor is Chromium-only. Exact-pinned
  `@trezor/connect-web@10.0.1` is imported at runtime only by
  `chrome/trezor/connectSdk.ts`. The SDK runs in the background worker with
  `env: "webextension"`, `coreMode: "auto"`, and debugging disabled. Trezor
  Suite Desktop or Suite Web owns device selection and approval. The published
  foreground-proxy package is not used. See
  [`TREZOR_DEPENDENCY_REVIEW.md`](../TREZOR_DEPENDENCY_REVIEW.md) and
  [the Trezor guide](../TREZOR.md).
- **Shared UI:** setup, onboarding, local brand presentation, device panel,
  derivation picker, address paging/selection, duplicate handling, sticky
  actions, and waiting status use `components/HardwareWallet/`. Trezor supplies
  only its provider adapter, official local assets, copy, and three fixed path
  templates. Leaving setup cancels only the active opaque operation ID. Address
  pages use the SDK bundle API, but Trezor's official UI may still request one
  Export approval per row; the current five-row page can therefore produce five
  approvals.
- **Setup route:** popup and side-panel launchers open the full-tab
  `index.html?route=add-trezor` path. The route survives unlock and takes
  priority over pending-request auto-routing. Fresh onboarding collects public
  rows first and commits them only inside the existing credential-first
  initialization marker.
- **Storage:** a Trezor account stores only `deviceId`, `hdPath`, and `hdIndex`
  in `accounts`. `trezorDevices` stores bounded public label/model metadata
  keyed by the lowercase address at `m/44'/60'/0'/0/0`. Exact codecs reject
  extra fields and malformed rows at the account-repository read boundary.
  Account/device writes share the wallet-secret and account locks plus the
  current master epoch. Removing the final account for an identity removes the
  device row; reset removes the entire key.
- **Trusted setup transport:** `background/trezorRouter.ts` owns
  `trezorConnect`, `trezorScan`, `trezorCancel`, `addTrezorAccounts`, and
  `getTrezorDevices`. These are exhaustive wallet-UI-only messages. The
  SDK's external reply transport is allowed only from `https://suite.trezor.io/*`
  by the manifest, with a pinned dependency patch enforcing the exact current
  top-level `/web/connect-popup` tab, sender origin, message size and outbound
  tab URL. This transport grants no WalletChan UI/provider authority. No Trezor content-script relay or USB permission wrapper is packaged.
- **Background operation manager:** `chrome/trezor/connectClient.ts` owns one
  opaque active operation, matching cancellation, a 90-second discovery
  deadline and ten-minute signing deadline. Cancelled/timed-out results are
  discarded; the slot stays occupied until the underlying SDK operation settles.
  `connectAdapter.ts` initializes once per worker and checks abort after each SDK
  await. Setup/scanning re-derives canonical identity and pins subsequent
  calls to the selected device path/instance/wallet state. Signing uses one SDK
  method at the stored derivation path, with Suite selecting the wallet; it does
  not export the canonical address again. Wrong-wallet signatures fail local
  recovery against the pinned account before any broadcast or signature release.
  No transient identifiers reach renderer or storage. Discovery retains the
  session only between its calls; terminal methods request release. Suite owns the
  transport/session lifecycle. `offscreenBridge.ts`
  is an export-only compatibility facade; Ledger and GridPlus use offscreen signing.
- **Exact transaction signing:** legacy and EIP-1559 requests use the durable
  Ledger hardware lifecycle with a Trezor-specific signer. EIP-2930-only,
  force-inclusion, EIP-7702, fee-token, and sponsored routes reject before
  device work. The SDK response boundary treats `v` as a canonical hexadecimal
  quantity, so typed-transaction recovery IDs `0x0` and `0x1` are valid even
  though they contain an odd number of hex digits; `r`, `s`, and serialized
  transaction data remain bounded byte strings. WalletChan reconstructs the
  serialized transaction, requires byte equality with the SDK serialization,
  recovers the pinned signer, repeats device/path/account/request/nonce/reset
  authorization in `beforeBroadcast`, then removes the prompt, begins Activity,
  and broadcasts those exact bytes.
- **Exact signature signing:** `personal_sign` passes the exact validated bytes
  in hex mode and independently recovers the returned signature. EIP-712 v3/v4
  remains governed by WalletChan's bounded validator; the adapter sends the
  normalized typed data plus exact locally computed domain/message hashes,
  deriving an omitted `EIP712Domain` schema with viem while preserving explicit
  domain definitions and field order. All hashes and the SDK use that same schema.
  It recovers against the local digest and exposes that digest when a device can
  display only hashes. Raw `eth_sign` fails before SDK interaction. Pending
  signature removal occurs only after final origin/topic/account/device/path
  authorization.
- **Auth and integrated flows:** ordinary Trezor signing accepts master or
  agent sessions; add/remove remains master-only and secret reveal remains
  agent-blocked. Trezor supports replacement transactions, the reduced
  WalletConnect transaction/personal/EIP-712 method set, Safe owner approval,
  native-gas Safe execution, single force inclusion and single-transaction Privacy Pools paths. Safe
  token gas, ERC-5792/cross-dapp batches, ERC-7715,
  multi-exit, batch force inclusion, sponsored transfer, and approval-cleanup
  mutation are centrally capability-gated and background-rejected.
- **Firefox release boundary:** the Trezor tile and route are compile-time
  absent; no Trezor setup chunk is produced. Authority-bearing background
  modules resolve to one fail-closed stub, the hardware offscreen target is not
  built, and post-build packaging removes local assets/relay files and rejects
  Trezor Suite origin/transport markers in every JavaScript artifact.
- **Production budgets and packaging:** the generated background bundle
  receives syntax-only Terser compaction with `compress: false` and
  `mangle: false` before the 4.25 MiB combined Safe Bunker/Trezor budget runs. This removes
  whitespace and comments without optimizer or identifier-rewrite semantics.
  Release scripts delete the exact same-version Chrome or Firefox ZIP before
  writing it, preventing `zip -r` from retaining stale chunks. Firefox removes
  the whole Trezor vendor subtree, including empty directories, before archive
  inspection.

Current emulator setup, supported scope, validation evidence and remaining
physical-device release gates live in [TREZOR.md](../TREZOR.md). WalletChan does
not yet send Trezor clear-signing metadata.

### Seed Phrase Architecture

- **BIP39**: 12-word mnemonics (128-bit entropy) using `@scure/bip39`
- **BIP44**: Derivation path `m/44'/60'/0'/0/{index}` using `@scure/bip32`
- **Seed Groups**: Each mnemonic creates a "group" that can derive multiple accounts. Groups have user-editable names (default "Seed #N").
- **Storage**: Mnemonics are encrypted separately in `mnemonicVault`. V2 uses a dedicated random mnemonic key (not the general/agent vault key), with a master-password wrapper in the vault and an independent V2 passkey wrapper. Each phrase ciphertext is bound to its key/group ID with AES-GCM AAD. V1 master-password-encrypted entries remain readable and are converted to V2 only during an atomic successful passkey setup; password-only users are not rewritten on unlock. V1 passkey records existed only in unreleased/local development builds. They remain readable to avoid stranding developer profiles, but all new local-account setup is intentionally upgrade-gated until biometric unlock is re-enabled as V2. Derived private keys remain in `pkVault` for routine signing.
- **Byte conversion**: Uses native `bytesToHex()` from `cryptoUtils.ts` instead of Node.js `Buffer` (not available in browser service worker)
- **Files**: the stable `mnemonicStorage.ts` encrypted-vault facade over the `mnemonic/` audit domain: `derivation.ts` (BIP39/44), `record.ts` / `crypto.ts` / `repository.ts` / `operations.ts` / `recovery.ts` (encrypted storage and recovery), `masterAccess.ts` (master-only call-stack capability), `integrity.ts` (master-wrapper/account proof), `addressPreview.ts` (secret-free public address derivation), `accountPersistence.ts` (shared collision, compensation, and cache-refresh boundary), and `accountHandlers.ts` (add/derive orchestration). UI entry points remain `SeedPhraseSetup.tsx` and `RevealSeedPhraseModal.tsx`.
- **Display**: Account dropdown shows seed group name + derivation index (e.g., "Seed #1 · #0"). Account settings shows derivation index in type label.
- **Generated phrase setup order**: Settings → Add Account generates and shows
  the recovery phrase first. After the user acknowledges saving it, a separate
  optional naming step labels the seed group and its first derived account.
  The mnemonic remains only in renderer memory until that final step submits
  `addSeedPhraseGroup`; backing out before submission persists nothing. The
  generated phrase starts concealed, and an amber backup checkbox in the
  sticky action region must be checked before Continue advances to naming.
- **Address picker (shared)**: `components/SeedAddressPicker.tsx` is the single picker UI used by both flows: (1) new-import in `SeedPhraseSetup`, and (2) "Derive Addresses" on an existing seed group in `AddAccount`. Each row renders avatar (ENS or blockie), ENS name, BIP44 index, truncated address, portfolio USD total (selected addresses only by default; explicit “Check all balances” discovery is sequential and aborted on unmount), a copy button, and an Etherscan-mainnet link. Selected new addresses use the amber commitment checkbox treatment, and the import/derive submit action uses `brand`. The picker calls the background `previewSeedAddresses` handler, which accepts EITHER a raw `mnemonic` (import flow, no auth) OR a `seedGroupId` (existing-group flow, decrypts the stored mnemonic — requires an unlocked master session, including biometric). Paginates 5 at a time. Existing-group mode initial-fetches `0..maxExistingIndex + 5` so users see their already-added real accounts in context (locked as "added"). `addSeedPhraseGroup` and `deriveSeedAccount` both accept `indices: number[]` — bankr/seed collisions are silently skipped, PK collisions still convert in place, and view-only impersonators are ignored so they can coexist with imported seed accounts. `addSeedPhraseGroup` prevalidates that at least one selected index can be imported or converted before creating a seed group or writing `mnemonicVault`; duplicate-only imports fail without persisting seed material. Generate flow is unchanged (always derives index 0; nothing to discover on a fresh mnemonic).

#### PK → Seed Phrase Account Conversion

When importing a seed phrase whose derived address matches an existing private key account, the extension converts the PK account to a seed phrase account **in-place** rather than creating a duplicate or throwing an error:

1. Derive private key + address at index N as usual
2. Check if the address already exists in non-impersonator accounts
3. If it matches a `privateKey` account → call `convertToSeedPhraseAccount()` to update type, add seedGroupId/derivationIndex, preserve same account ID, display name, and vault entry. Skip `addKeyToVault` (key already in vault under same ID).
4. If it matches a `bankr` or `seedPhrase` account → skip/error as a duplicate; if it matches only a view-only `impersonator`, import the seed account alongside it
5. This applies to both `addSeedPhraseGroup` (index 0) and `deriveSeedAccount` (index N) handlers

### Account Selection

- Users can configure supported account types during onboarding and add Ledger
  or view-only accounts later from Account Settings
- When both accounts are set up, the first account added becomes the default active account
- Only tabs whose current origin has an approved dapp connection (or an active
  connection prompt) maintain an account selection in `tabAccounts`. Their
  first scoped lookup snapshots the current global account so later global
  changes cannot redirect that dapp.
- Tabs without a connected dapp always resolve and update the shared global
  account. Activating or navigating an ordinary tab clears any stale per-tab
  override; rejecting/disconnecting a dapp does the same. Activating a connected
  dapp tab promotes its scoped account to the shared global fallback, so the
  next ordinary tab follows the most recently active connected account without
  retaining an account of its own.
- The popup/sidepanel resolves the account for the currently active browser tab,
  including when rendered from a detached extension popup.
- Provider initialization, `eth_accounts`, connection approval, transaction and
  signature intake, ERC-5792 capabilities/batches, and ERC-7715 all resolve the
  sender tab's account. Pending signing requests remain pinned to that account.
- Account switching emits `accountsChanged` only in that tab and only when its
  top-level origin has a dapp permission grant. Closing a tab removes its map.
- Removing an account first revokes every exact-origin dapp grant for currently
  connected tabs mapped to that account. Revocation emits `accountsChanged([])`
  before account metadata is deleted; the tab is never silently remapped to the
  wallet's unrelated global fallback account. Because grants are origin-wide,
  every open tab for an affected exact origin is disconnected together. A
  pending connection prompt whose tab selected the removed account is cancelled
  with `4100`; connection approval and removal share one account-binding lock,
  so a queued approval cannot grant the fallback account after deletion.

### Address Synchronization

The extension maintains address consistency between storage and the active account:

1. **On Onboarding**: When both account types are configured, the first account's address (PK account) is saved to `chrome.storage.sync.address` since it becomes the active account.

2. **On Account Switch**: The extension asks the background worker to select
   the account for the active browser tab. `accounts/tabResolver.ts` stores a
   `tabAccounts` override only when that tab has a connected/pending dapp;
   otherwise it clears any stale override and updates the shared
   `activeAccountId` / `address` / `displayAddress`. A connected-tab selection
   also refreshes those global fallback fields while preserving every other
   connected tab's override. The UI sends `setAccount` only to the selected tab.
   Global address writes are never broadcast to every tab.

3. **On Bankr API Key & Address Change**: The Account Settings form calls
   `saveBankrApiKeyAndAddress`, which saves the new API key and updates the
   Bankr account's `accounts[].address` entry. If that account is active, the
   background worker also syncs `chrome.storage.sync.address/displayAddress`
   and broadcasts `accountsUpdated`.

4. **On Content Script Init**: `inject.ts` asks the background for the
   sender-bound tab account before announcing the provider. The global synced
   address is used only as a legacy fallback if no account metadata is available.

5. **On Address Change**: The inject.ts `setAddress` handler updates the provider's private address state for every tab, but emits `accountsChanged` only when the exact top-level site origin has a stored `dappPermissions` grant.

### Transaction Routing

When a dApp initiates a transaction:

1. Extension checks the active account type for that tab
2. **Bankr Account**: Transaction submitted to Bankr API → API executes → returns tx hash
3. **PK Account**: Transaction signed locally with viem → broadcast to RPC → returns tx hash

For detailed implementation of private key accounts, see [PK_ACCOUNTS.md](../PK_ACCOUNTS.md).

### Private account messages

`lib/privateAccountMessage.ts` sends onboarding credentials, key, seed and Bankr imports,
seed previews and GridPlus pairing codes directly to the background using
a one-use ticket. See the [transport checks](../security/reviews.md#account-setup-and-import-messages).

### GridPlus initial onboarding (Chromium builds)

`gridPlusOnboardingBegin` is restricted to a live top-level onboarding document
and empty wallet. `setupAuthorization.ts` binds memory-only pairing stages to
document ID, auth epoch and TTL. Pairing/address selection precedes the ordinary
password step, with no pre-password persistence. `gridPlusCompleteOnboarding`
consumes the ticket, initializes the normal master vault through the existing
marker lifecycle, then invokes normal master-only GridPlus import with fresh
wallet UID/path/address proofs. Failed incomplete setup rolls back. Closing the
onboarding keepalive port synchronously drops its stage and revokes finalization
authority. Existing-wallet setup and all signing authorization stay unchanged.

### GridPlus build size

Chromium builds reuse the background Terser formatter for
`background.js` and `offscreen.js`, shortening local variables while preserving function, class and
property names. The offscreen CSP check and package size limits still apply.
Firefox skips the offscreen build.

### GridPlus on-device contract decoding

Legacy, EIP-1559 and type-4 signing use `gridplus/deviceReview.ts` inside
the serialized operation. Public ABI metadata comes from bounded Sourcify
requests. A reported proxy implementation must match a fresh configured RPC
lookup. The selected ABI and nested calls are resolved again before the prompt
and after approval. The browser ERC-7730 preview is independent. Recursive multicall and Safe
CALL definitions share a budget of eight inner calls and three levels.
Canonical ERC-7821 self-batches reuse the history decoder and batch encoder
to bind every wallet row. The device receives only the outer execute ABI.
Confirmation proceeds to hardware signing without another extension window.
Only the background selects the decoder.

Offscreen validates exact canonical calldata, targets and order, compiles
the SDK RLP decoder before review and repeats validation at signing. The
limits are 1,024 decoder bytes and 3,019 total bytes including an eight-byte
decoder header when attached. No automatic SDK lookup or weaker retry.
See [GridPlus](../GRIDPLUS.md) for supported layouts and build controls.

### GridPlus EIP-7702 and shared EOA execution

A Chromium build can withdraw features with `VITE_GRIDPLUS_DISABLE`. Privacy
Pools routing uses the shared single-transaction capability for Shield,
direct Unshield and public exits. Multi-exit selection, preparation and
submission also require multi-exit and batch capabilities. The account
opt-out blocks delegated execution. Existing master checks still apply.


`chrome/eoaExecution/signer.ts` adapts local key and GridPlus signing below the
existing batch coordinators. `authorization.ts` is the single atomic-batch
delegate-recheck/default-repair owner used by ordinary and cross-dapp batching;
`delegation.ts` prepares explicit Set/Revoke for local and hardware confirmation.
GridPlus auth and outer approvals use SDK encodings 6 and 7, independent signature
recovery, one pinned session epoch, live firmware >=0.18.9, unchanged device/card/
path/pairing checks, and a post-approval nonce check. Existing delegation receives
a final onchain check before a device-signed self-call is broadcast.

Only Chromium builds grant GridPlus eip7702/erc5792Batch/crossDappBatch.
UI planning, provider capabilities, intake and execution share the capability
owner. Cross-dapp edits are blocked during signing and the final authorization
checks the stored batch snapshot. Batch signing adds no public RPC method or new secret storage format. The existing crossDappBatch.accountType additionally accepts
GridPlus; previous records remain unchanged. Chromium builds reuse the shared
executor for direct swaps/bridges, staking and approval cleanup, plus Privacy
Pools single and multi-exit requests. The adapter also dispatches internal typed
data for token-gas UserOperations, sponsored transfers and master-only ERC-7715
grants. Token-gas authorization retains the bundler's current-nonce semantics;
all four confirmation surfaces and Safe execution share this signer. Device
session and request authorization are checked again after device approval and
before submission. Single force inclusion uses the hardware transaction signer.
Batch force inclusion and raw `eth_sign` remain disabled. See
GRIDPLUS.md for acceptance limits and recovery.

### GridPlus account-wide EIP-7702 opt-out

`GridPlusAccount.eip7702Disabled?: boolean` defaults to enabled when absent. Trusted wallet UI sends `gridPlusSet7702Enabled` with the exact account ID and a boolean `enabled`; background requires an unlocked, unchanged session and serializes the metadata update with account/secret workflows. An optional `bundleId` is accepted only when disabling and must identify a pending batch pinned to that GridPlus account. The first-action rejection claim covers persistence and normal batch rejection. Provider capabilities re-read the connected GridPlus account and omit batching when disabled; `wallet_sendCalls` returns atomic-not-supported before queuing. Shared execution eligibility blocks delegation setup, atomic batches/swaps and permission grants; token-paid gas offers native payment only. Device guards re-read the preference and use an in-memory revision at final release/broadcast, including disable/re-enable races; the resolved fee signer retains that revision through bundler submission. Ordinary signing and empty zero-address delegation revocation remain available. Existing delegation/grants are not revoked by the local setting.
