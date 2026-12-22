# Cross-domain security rules

## Security Invariants

These must always hold true. Violations indicate a security bug.

1. **Stored private keys and mnemonics leave the service worker only through an explicit trusted-UI secret flow** - Persisted secrets are decrypted in `sessionCache.ts` / `mnemonicStorage.ts`, used for signing in `txHandlers.ts` / `localSigner.ts`, and never sent to content scripts or webpages. Password-gated, agent-blocked `revealPrivateKey` / `revealSeedPhrase` responses may return a stored secret only to an exact top-level WalletChan UI document. A newly generated or imported secret necessarily exists in that trusted renderer while the user records or reviews it; generated recovery material is staged there and is not persisted until the user acknowledges backup and explicitly saves it.
   Secret import/display controls disable spellcheck, autocorrect,
   capitalization, and autocomplete so pasted recovery material is not offered
   to browser or operating-system text services.
   Bankr API-key drafts are also cleared from renderer state on every manual,
   automatic, or externally broadcast lock, so a draft created under master
   authorization cannot reappear after an agent-password unlock.

2. **No secrets in console logs** - Never `console.log` passwords, API keys, private keys, or vault keys. Grep for `console.log` near sensitive variables when reviewing changes.

3. **Agent password blocks all account/secret modifications** - Every handler that modifies secrets or account structure checks `getPasswordType() === "agent"` and returns an error. The UI hides these options too, but backend enforcement is the true security boundary.

3a. **Ledger keys never enter extension memory or storage** - The offscreen
   Ledger SDK receives unsigned transaction/message/typed-data payloads and
   returns only public addresses or signatures. Account persistence contains
   public device/path metadata only. Every signing session re-identifies the
   device, and the service worker locally recovers the returned signature before
   broadcast/release. Adding Ledger accounts is master-only; normal signing may
   use a live master or agent session. Ledger pairing/scan routes are exact
   trusted-wallet-UI messages, not provider messages. Pending Ledger requests
   reach the offscreen signer only from the exact extension service-worker
   sender URL and extension ID; content scripts, renderer pages, foreign IDs,
   query/hash variants, and path lookalikes are rejected before dispatch.
   Ledger account/device persistence is the durable import commit, while the
   subsequent active-account preference update is best-effort and cannot
   produce a false failed-import response after data was committed.
   During fresh-wallet onboarding, WebHID discovery occurs before credential
   creation but retains public selection metadata only. The account/device
   write is deferred until the master credential is initialized under the
   active onboarding marker, so the existing rollback removes any partial
   credential and Ledger metadata together.
   Fee-payment capability discovery rejects Ledger before inspecting any
   onchain delegate, so even a pre-delegated address cannot enter the ERC-4337
   token-funded gas path that has no hardware signing implementation.
   Safe owner approval sends only the locally rebuilt, chain-bound SafeTx
   EIP-712 payload through this same recovered-signer boundary. Native-gas Safe
   execution sends only the exact outer `execTransaction` envelope through the
   existing recovered raw-transaction boundary; token-funded Safe execution
   remains rejected before quote consumption because it requires EIP-7702.
   Pending Ledger requests
   remain durable during the hardware prompt, but the existing synchronous
   first-action claim blocks confirm/edit/reject races across popup, side panel,
   and full-page renderers. Transaction removal and Activity creation occur
   only after recovered-signer and final-authorization checks in the
   pre-broadcast callback; signature removal occurs only after those same final
   release checks. Renderer-side edit locks are UX defense-in-depth, not the
   concurrency boundary.

3b. **Trezor approval cannot substitute for WalletChan authority** - Connect
   10 is confined to the background adapter and its current Suite approval
   channel. No password, vault key, private key, seed phrase, API key, PIN or
   passphrase is supplied by WalletChan. The adapter returns only bounded
   public addresses or signatures. Discovery/scanning rebinds canonical wallet
   identity and pins subsequent calls to that device/wallet. Signing uses one
   direct SDK method at the exact stored path; its returned signature must prove
   the pinned account locally before any effect. It does not repeat address
   export or trust an earlier SDK session as signing authority. Upstream
   errors are bounded and normalized. Transaction `v` is a canonical hex
   quantity (`0x0`/`0x1` valid); signature words and serialized transactions
   remain bounded bytes. Every result is recovered against the exact pinned
   account/payload, and account/device/path/origin/topic/reset/nonce authority
   is repeated before broadcast, Safe publication or signature release.

4. **Encryption uses fresh randomness** - Every encryption operation generates a new random salt and IV. Never reuse salt/IV pairs.

5. **Service worker suspend clears plaintext memory** - `background/lifecycle/maintenance.ts`, registered by lifecycle composition, calls `clearInMemoryAuthCache()`, which clears the API key, password, private-key vault, general/privacy/mnemonic keys, password type, and session ID together. An eligible split native-session capability may rehydrate afterward only through the restoration policy below.

6. **Timed auto-lock clears every in-memory credential after wallet-surface inactivity** - All cached credential getters, including `getCachedVaultKey()`, `getCachedMnemonicKey()`, `getCachedPrivacyKey()`, and `getPasswordType()`, enforce one coherent lease. Any registered trusted popup, side panel, or full-page wallet surface pauses finite expiry; the last close starts the configured timer. Expiry clears the API key, password, private-key vault, every cached key, and password type together.
   Missing or invalid settings resolve to the finite 15-minute default and are
   initialized on install/update. Only an exact stored `0` enables Never.
   Registration evaluates any previous idle deadline before adding presence,
   so opening a surface cannot revive an expired capability.

7. **Unified restoration is lease-, factor-, and policy-bound** -
   `tryRestoreSession()` re-reads the authoritative timeout before restoration.
   The V1 unified envelope authenticates session ID, unlock method,
   master/agent type, current wrapper/passkey fingerprint, timeout, lease
   state, bounded renderer IDs, last active time, exact idle expiry, and
   privacy-key identity as AES-GCM AAD. The same persisted renderer ID may prove
   continuous presence across a worker restart. Without that match, an active
   record is treated conservatively as closed at its last authenticated
   heartbeat and an idle record must satisfy `Date.now() < idleExpiresAt`.
   Every heartbeat/lease rewrite uses a fresh IV. Any timeout change revokes
   the old envelope.
   After the authoritative timeout read, a coherent live authorization
   generation makes restoration an idempotent success: no persisted envelope
   is consumed, no unlock callback runs, no auth epoch rotates, and a fresh V2
   passkey session retains its live-only mnemonic key. A null cached plaintext
   password alone is never treated as a lost session because passkey master
   sessions are passwordless by design.
   Cold passkey restoration intentionally omits the mnemonic key. Seed setup,
   import, preview, derive, and persistence must query the live capability and
   complete a fresh WebAuthn assertion before continuing; persisted V2 record
   capability alone is not sufficient.
   Password and passkey restoration require native
   memory-backed `chrome.storage.session` (available in WalletChan's supported
   Chrome and Firefox versions). The fallback for browsers/forks without it
   stores only non-secret state; old fallback password/vault ciphertext and key
   halves are proactively removed, and both finite and Never sessions relock
   after a worker restart.
   Native unified envelopes are exact-field and allocation-bounded before
   base64 decoding: recovery key and IV are exactly 32 and 12 bytes; plaintext
   is exactly 32 bytes for general-only or 64 bytes for general+privacy, plus
   the AES-GCM tag. Agent records with privacy material fail closed. Current
   factor fingerprints must match, and the restored general/private capability
   must pass normal vault/privacy integrity checks. Malformed, ambiguous,
   stale, tampered, or torn records return locked and delete both recovery
   halves. The decrypted capability crosses restoration only as a
   symbol-branded, non-enumerable call-stack object, so a runtime message or
   structured clone cannot forge it. Released password-Never/passkey records
   are read only for one-time migration; a released passkey record cannot cold
   restore a configured Shield identity without a fresh assertion.

7a. **Factor removal revokes restoration before commit** - Passkey and agent
   removal first prove master recovery, including the privacy key/recovery when
   `privacyVault` exists. A passkey-only compatibility record must still have
   its matching live privacy capability; the explicit verified main password
   adds the master wrapper before the passkey wrapper is removed. The handler
   then removes the local `sessionEncKey`
   half before deleting the factor. Failure to revoke leaves the factor
   untouched. Once the factor commit succeeds, in-memory authority is cleared
   synchronously; failure to clear the remaining native ciphertext cannot
   restore a session because its key half is already gone. Password rotation
   changes the master wrapper and clears the agent wrapper atomically, so an
   old envelope is non-restorable even if post-commit residue cleanup fails.

8. **Content script only forwards whitelisted message types** - `inject.ts` only bridges the documented dapp-facing allowlist from page to background: transaction/signature requests, RPC proxy calls, chain add/switch/watch-asset prompts, and ERC-5792 capability/batch/status methods. In the reverse direction, only `setAddress`, `setChainId`, and `setAccount` are forwarded from background to the webpage.

9. **No `eval()` or dynamic code execution** - MV3 CSP prevents this, but also verify no `new Function()` or similar patterns exist.

10. **Secret-returning handlers verify sender origin** - Handlers like `getCachedApiKey`, `revealPrivateKey`, `revealSeedPhrase`, and `generateMnemonic` check `isTrustedWalletUiSender(sender)` to require top-level `index.html` / `onboarding.html`, not a content script or web-accessible ENS page.

10a. **Explicit master verification proves current recovery** - Key/phrase
    reveal and biometric setup do not accept wrapper decryption alone. The
    candidate general key must recover the current Bankr credential and every
    local account binding, and V2 mnemonic recovery/key-check verification must
    succeed. A validly encrypted replacement wrapper around an unrelated key
    therefore cannot authorize secrets already cached by a biometric session.

10b. **Plaintext reveal is linearized with auth teardown** -
    `secrets/revealHandlers.ts` (behind the stable
    `secretRevealHandlers.ts` facade) captures the current authentication epoch before
    explicit master verification, then owns the wallet-secret operation lock
    through the final session/epoch recheck, decryption, and synchronous
    `sendResponse` invocation. A manual/automatic lock, password rotation,
    factor removal, or reset that wins first yields no key or phrase; if reveal
    wins first, its response is emitted before the queued teardown completes.
    Passkey password preflight uses the same capture-before-verify rule so a
    concurrent lock cannot be adopted as a fresh setup epoch.

11. **Password change proves recovery before clearing factors, then writes atomically** - `handleChangePassword` re-verifies the explicit master password. It requires the unwrapped general key to be exactly 32 bytes, recover a non-empty stored Bankr credential, decrypt every `pkVault` entry, and reproduce every current private-key/seed account address. For V2 it also unwraps the mnemonic key through the master wrapper, validates every BIP39 phrase and seed-group record, and re-derives every seed-account address. A present `privacyVault` must independently authenticate and decrypt before its unchanged privacy key is rewrapped. A passkey-only compatibility record additionally requires the matching raw privacy capability from the live fresh biometric session; otherwise rotation fails without changing any factor. Only then does rotation prepare new wrappers, finish residual legacy API/`pkVault` migrations, and clear agent/passkey wrappers in one `chrome.storage.local.set()`. A corrupt or mismatched-but-decryptable wrapper therefore preserves the old password and passkey instead of destroying the last working recovery factor. V1 phrases are re-encrypted in memory; current general-vault, V2 mnemonic, and privacy recovery ciphertext remain unchanged.

11a. **The released private-key vault is bounded without a format migration** -
    `vault/recordCodec.ts` rejects unknown versions, malformed AES-GCM fields,
    more than 10,000 entries, and IDs longer than 512 characters before
    cryptographic work. Structurally valid V1 duplicate IDs remain readable to
    avoid locking out an existing race-affected profile, but every save,
    add/remove, and password/vault-key migration preparation rejects them with
    zero writes. Frozen released V1 ciphertext remains byte-for-byte unchanged.

12. **Duplicate-only seed imports do not persist secrets** - `addSeedPhraseGroup` validates that at least one selected derivation index can be imported or converted before creating `seedGroups` metadata or writing the encrypted mnemonic to `mnemonicVault`.

12a. **Seed persistence cannot silently generate recovery material** - The
    extension-only `generateMnemonic` response is staged in renderer memory and
    shown for backup first. `addSeedPhraseGroup` requires that phrase as input;
    a missing phrase fails instead of creating a persisted, unacknowledged
    recovery secret.

12b. **Fresh onboarding never guesses that recovery material is disposable** -
    `onboarding/state.ts` owns the frozen marker codec, authoritative-data
    classification, completeness proof, and rollback cleanup;

    `onboarding/lifecycle.ts` owns marker transitions without cryptography; and
    `onboarding/credential.ts` owns only the marker-bound first encrypted
    credential commit. `onboardingInitialization.ts` is an export-only facade.
    Credentials, general/agent/passkey wrappers, PK/mnemonic vaults, account
    rows, and seed-group metadata are the authoritative unmarked-state boundary.
    Any such partial state is preserved and requires explicit recovery/reset.
    With no authoritative state, begin clears stale grants, pending/result
    routes, wallet-scoped caches, session recovery, and account mirrors, then
    tears down WalletConnect sessions/pairings and rotates the SDK namespace
    before writing the setup marker. A failed namespace cutover writes no marker
    or credential, and harmless ENS/avatar preview caches cannot block setup.

12c. **Legacy account migration is linearizable** - `onInstalled` and the
    renderer fallback share the wallet secret-operation lock and re-read inside
    it before creating the v0.x Bankr account. Only one generated account ID can
    commit. If an older build already left a stale or missing `activeAccountId`, active
    account resolution repairs it to the first intact account while preserving
    every valid Bankr/private-key/seed selection. Malformed legacy EVM addresses
    leave the encrypted credential untouched and create no account row.

12d. **Privacy recovery is independent and explicit-release-only** - First eligible Private-mode entry
    may generate one separate 12-word Privacy Pools phrase only inside the
    service worker, under the wallet-secret lock and a live password or fresh
    biometric master auth epoch. A successful assertion from a biometric
    factor that predates Shield may first create an empty passkey-only vault;
    it contains no phrase until a custody account enters Private mode. The exact
    `privacyVault` codec requires at least one valid recovery wrapper, rejects
    malformed or oversized records, and never overwrites invalid storage.
    Ordinary Shield routes return only public status. The one exception is
    `privacyRevealRecovery`, which requires an explicitly entered current main
    password and returns plaintext only to the exact trusted Settings document.
    Successful reveal/restore writes only a key-ID-and-vault-revision-bound
    non-secret backup marker. Replacing an existing phrase additionally
    requires that exact marker and both explicit loss acknowledgements. Restore
    validates BIP-39 before authorization or storage mutation, preserves the
    dedicated privacy-key capability, commits a new versioned identity under
    the wallet-secret lock, and deletes only rebuildable privacy indexes. A
    cleanup failure restores the previous encrypted vault record; the Settings
    renderer starts a bounded rescan only after restore succeeds.
    The renderer's Public/Private presentation toggle grants no authority and
    does not wait for initialization; it only sends the existing trusted-UI
    request, whose background gates remain authoritative. Agent sessions and
    active impersonator accounts cannot create, reveal,
    restore, or rescan the phrase; repeat initialization is a byte-for-byte
    no-op once initialized.

12e. **Privacy protocol dependencies are fixed and non-custodial** -
    `privacy-pools.protocol.json` pins the exact official SDK version, npm
    integrity, tarball digest, upstream commit, empty patch list, and all six
    circuit artifact hashes. `privacy/protocol/primitives.ts` exposes only
    bounded derivation/commitment operations; SDK private-key contract helpers,
    RPC clients, and submission helpers are outside the WalletChan boundary.
    The background build resolves the SDK import to the same pinned package's
    pure `src/crypto.ts` source because its published root barrel eagerly
    evaluates `snarkjs`/`ffjavascript` Blob-worker setup that MV3 service
    workers do not support. A post-bundle guard rejects those worker markers;
    the proof dependency remains confined to the offscreen worker build. The
    manifest separately pins `poseidon-lite@0.3.0` and widths `[1, 2, 3]` as
    the service-worker hashing adapter. Differential and fixed vectors match
    the official SDK, while the build rejects the dependency that eagerly
    parses unused all-width Poseidon parameters on every worker wake.
    `privacy/protocol/artifacts.ts` rejects wrong origins, byte lengths, or
    digests and has no remote fallback. The offscreen bridge accepts only one
    fixed public self-test or one exact bounded real proof request through a
    nonce-bound internal message.
    Its packaged worker forces the pinned `snarkjs@0.7.5` prover and verifier
    onto supported
    single-thread curves, avoiding the upstream Blob-worker default prohibited
    by MV3 CSP. Real commitment/withdrawal circuit inputs reach only this
    one-shot worker, which locally verifies the proof before returning bounded
    proof/signals to the service worker. Phrase and wallet keys never enter it.
    A failed real proof request gets one clean offscreen-document retry; the
    packaged browser rehearsal also exercises this normal requested-proof path.
    `privacy-prover.budgets.json` is enforced after every extension build and
    caps the clean package, raw artifacts, prover worker, background bundle,
    first/restart self-test duration, Chromium process-tree peak RSS delta, and
    proof concurrency. The packaged Chromium rehearsal enforces both duration
    and memory across a closed/reopened extension page. The v4 licensing
    decision covers the extension under GPL-3.0-only and preserves
    `snarkjs@0.7.5` attribution. Every build packages the full GPL text,
    third-party notices, and exact-version source directions. Release/store zip
    commands require extension version 4.0.0 or later.

12f. **Privacy deployment support is an exact fail-closed allowlist** - The
    official Privacy Pools app commit, Sepolia/mainnet chains, ETH pools, scopes,
    deployment block, Entrypoint proxy and EIP-1967 implementation, both
    verifiers, asset config, and all five runtime bytecode identities are
    immutable release pins under `privacy/deployment/`. The runtime verifies
    the onchain fields before proving. The official website's app-only `1 ETH`
    setting is not an onchain constraint and is deliberately not enforced;
    quote amounts remain `uint256`-valid, minimum-bound, balance-bound, and
    gas-aware. ERC-20 deployments remain absent. The build scripts select one
    immutable profile at compile time with no runtime or remote override:
    normal dev/production commands use `mainnet-production`, while the dedicated
    Sepolia commands use `sepolia-local-beta`. Profile-isolated IndexedDB names
    prevent Sepolia and mainnet lineage from mixing. Bankr remains blocked on Sepolia; mainnet
    Bankr submission uses the same pinned privacy authorization immediately
    before its irreversible effect boundary. RPC
    unavailability or any drift returns only a bounded generic retry status to
    the renderer.

12g. **Shield review intent cannot become an implicit transaction** -
    `privacy/deposit/intent.ts` creates one exact active-chain native-deposit call
    with the ABI encoder, then independently checks the selector, one-word
    precommitment argument, source, pinned Entrypoint, chain, transaction
    value, onchain fee math, and protocol scalar bounds without using that
    decoder. The type is fixed to `submittable: false`; the final uint32
    derivation index is reserved for this disposable review and is neither
    stored nor returned. The separate `privacy/operations/` type repeats the
    checks, reserves a distinct index in `0..0xfffffffe`, encrypts its index,
    precommitment, and calldata, and atomically persists that record with the
    next-index counter. Renderer data remains `submittable: false`; only the
    background can create its trusted account-pinned normal confirmation. The
    local transaction path repeats the encrypted intent/deployment/account/auth
    checks immediately before raw RPC publication. Receipt handling accepts only
    the exact ETH-pool event. The trusted renderer receives balance aggregates
    only: total value confirmed in the pinned pool, the subset locally verified
    as privately withdrawable, the subset awaiting ASP review, and publicly
    recoverable value scoped to the active original depositor. Newly confirmed
    operation sidecars are de-duplicated
    against encrypted commitments by public source-operation ID; no label,
    commitment, precommitment, derivation index, or account inventory is added
    to the response. An exact operation/transaction/account/chain/value binding
    may mirror only `{version, operationId, state, updatedAt, amountWei,
    shieldedAmountWei}` onto the normal transaction-history row so main
    Activity can render the current stage. Matching transaction-history
    notifications only trigger a bounded reload/sync and convey no Shield
    secret. A one-shot MV3 alarm may restore an eligible browser session, but
    does not depend on it: the public operation sidecar is sufficient to bind
    the returned deposit and locally verify both Merkle memberships against the
    onchain association root and a known pool state root. That locked-safe path
    may advance only to `asp_approved`; it cannot derive private note lineage or
    spendable balance. The first atomic `asp_approved` transition emits one
    native notification whose generic copy contains no amount, account, chain,
    label, commitment, or other Shield metadata. `private_ready` still requires
    the authenticated privacy key and full secret-derived lineage verification.
    The alarm reschedules only for pending/retry/Proof-of-Association states.
    A pre-effect Shield rejection removes the pending request before
    deleting its encrypted operation, while its already-advanced derivation
    cursor is never rewound. A user-rejected public-withdrawal record remains
    encrypted in the background long enough to release its commitment claim safely, but
    `privacyListShieldOperations` omits that `wallet_rejected` projection from
    user-facing Activity. This presentation filter does not delete or disguise
    genuine proof, submission, revert, ambiguity, or recovery failures.

12h. **Private exits and public recovery retain separate authorities** -
    Unshield verifies a pinned relayer's EIP-712 signer, bounded response,
    recipient, fee math, expiry, ASP/state roots and membership, local proof,
    all public signals, and the auth epoch immediately before POST. The durable
    state moves to submission-unknown before that irreversible boundary, and
    restart recovery uses receipt plus nullifier state instead of blind retry.
    A cold privacy key does not block receipt observation: the public Withdrawn
    event must match the durable amount and pinned Entrypoint processooor before
    the operation reaches `public_confirmed`. Secret spent-nullifier and
    replacement-commitment reconciliation remains unlock-gated and alone may
    advance `private_balance_updated`.
    Receiver-paid Unshield skips the relayer but not these proof or membership
    checks. Its exact recipient-owned signer pays gas and is the public
    `processooor`; normal transaction confirmation is mandatory, all three
    signing account types reuse their existing pinned paths, impersonators are
    rejected, and Sepolia Bankr mutation remains disabled. A direct receipt is
    accepted only when amount, recipient processooor, spent nullifier, and new
    commitment match the encrypted intent.
    ASP and materialization status writes are guarded by the exact encrypted
    commitment revision and status they inspected. They cannot replay a stale
    eligibility decision over a newer Unshield or ragequit claim; exit claims
    and releases use the same compare-and-set boundary.
    Every relayed, receiver-paid, and ragequit preparation also derives the
    selected note's current one-input nullifier hash and reads the pool's
    `nullifierHashes` mapping before proof generation and immediately before
    the encrypted claim. A spent note, an invalid local derivation, or an RPC
    failure is fail-closed as bounded balance synchronization; stale local
    state cannot proceed to gas simulation or publication.
    The ASP root must equal `Entrypoint.latestRoot()`; the state root must
    equal the pool's current root or one of the remaining 63 entries in its
    64-slot root history, matching the contract's exact latest-ASP/known-state
    acceptance rules. Both conditions are re-read immediately before relayer
    submission.
    Public ASP snapshots are frozen and cached by both roots for the worker's
    lifetime; each use still re-reads onchain authority. Tree hashing uses the
    serialized prover coordinator's exact-background/nonce-bound offscreen
    transport with an exact `compute-tree-roots` codec. Its payload contains
    public leaves only, and its result contains two bounded field roots only.
    A worker-computed root pair must match the ASP pair; the pair is read again
    after loading to reject a moving snapshot. Membership sets are held in a
    WeakMap keyed by the exact frozen leaf object, never reconstructed from a
    caller's claimed roots. Website/extension use one policy for nonzero field
    range, canonical strings, uniqueness, 100,000 leaves per tree, and bounded
    streaming leaf downloads of at most 16,500,000 bytes. No new persisted keys,
    signing permissions, or account-type exceptions are introduced.
    Public recovery is offered as soon as an exact confirmed
    deposit is indexed, including while ASP review is pending, when Proof of
    Association is required, after decline/removal, and when its ASP
    endpoint/root cannot currently be verified. Pending review or ASP outage
    never grants private spendability. Local commitment materialization runs
    before ASP transport and repeats at the public-recovery preparation boundary;
    the renderer may keep the action visible from the bounded account-bound
    indexed-operation summary, but that summary cannot authorize proof or
    signing. Transaction-detail recovery additionally sends the bounded source
    Shield operation ID; the background matches it against the decrypted
    commitment's `sourceOperationId` and never falls back to a different
    deposit. A successful ASP response that omits a newly confirmed label is
    treated only as not-yet-indexed and remains pending. ASP transport,
    malformed/injected response, deposit-binding, or local verification
    failures are projected internally as retryable `asp_unavailable`, not as
    an ASP compliance decision;
    `poi_required` is projected separately as action required. A transient
    refresh failure does not erase previously verified private-ready
    membership. Background diagnostics log only controlled phase names and
    aggregate counts, never labels, commitments, transaction hashes, accounts,
    or amounts. Recovery requires the exact original
    depositor, verifies the current partial-withdrawal
    lineage and four commitment signals, then uses the same trusted local
    confirmation boundary. Commitment-signal binding distinguishes the deposit
    precommitment `Poseidon(nullifier, secret)` from the spent-nullifier hash
    `Poseidon(nullifier)` and checks the exact circuit order against the pinned
    artifacts. Rejection restores the claimed commitment's prior ASP status.
    An atomic same-account batch binds 2–8 distinct commitments to one immutable
    operation-ID/call order and cannot be edited, split, or paid through an
    alternate fee path. Success decodes every Ragequit log and requires a
    one-to-one exact event match before each source activity becomes terminal.
    Agent and impersonator accounts fail before
    relayer quote/proof publication or signing. Sepolia Bankr accounts also
    fail before mutation. Production Bankr, private-key, seed-phrase, Ledger,
    Trezor and GridPlus accounts may act only for an exact pinned original depositor.
    Private-key/seed accounts share one bounded raw-RPC path, Bankr uses its
    separately authorized submission path, and Ledger/Trezor use guarded
    single-transaction hardware paths. GridPlus can also sign atomic multi-exit
    batches when its single-exit, multi-exit and batch capabilities are enabled.
    Local note records are canonicalized by immutable deposit lineage and the
    greatest withdrawal index. Same-index commitment forks fail closed;
    materialization cannot recreate a superseded index-zero note for an already
    represented Shield operation. When the confirmation-safe event cache is
    current, authenticated sync deterministically follows every Withdrawn and
    Ragequit event to reconstruct the current note, preserves the source
    operation binding, and quarantines only strictly older indices. Receipt
    recovery runs before ASP refresh, so ASP transport or duplicate-label
    failures cannot strand an already-confirmed receiver-paid operation.

12i. **Account removal and reset cannot silently orphan Shield funds** -
    Account deletion checks Shield safety once before any dapp revocation and
    again inside the final account/secret mutation lock. Pending or ambiguous
    deposits, in-flight public recovery, every unspent commitment, or an
    existing privacy identity whose key cannot be authenticated blocks the
    deletion. Reset exposes only a public `{hasShieldData, backupVerified}`
    preflight and requires an exact boolean acknowledgement when Shield data
    exists before installing the destructive barrier. The reset manifest owns
    `privacyVault`, `privacyRecoveryBackup`, deletion of both profiles'
    encrypted privacy databases, and the active disposable event database; a
    renderer cannot narrow that deletion set.

13. **Signing confirmation preserves explicit user control** -
    `handleConfirmTransaction`, `handleConfirmTransactionAsync`, and
    `transactions/localConfirmation.ts:handleConfirmTransactionAsyncPK` do not
    reject a transaction because of request age. Signature confirmation,
    ERC-5792 Bankr/PK/seed confirmation, and cross-dapp batch confirmation apply
    the same rule. Injected transaction/signature/batch result listeners are
    unbounded, and periodic maintenance does not sweep `pendingTxRequests`,
    `pendingSignatureRequests`, or `pendingBatchTxRequests`. WalletConnect keeps
    unresolved transaction/signature routes without an age limit. Prompts
    remain reviewable until confirm, reject, authorization/session
    cancellation, account removal, or reset resolves them.
    The local handler still resolves only the account
    pinned at intake, verifies `tx.from`, restores the PK/seed key through the
    existing master/agent/restorable-session paths, removes the prompt, revalidates
    live request authority, and transfers reset exclusion to an effect lease.
    `transactions/localExecution.ts` signs once and rechecks the exact account,
    dapp/WalletConnect authority, and any persistent EIP-7702 master epoch in
    `beforeBroadcast`, immediately before signed bytes cross the RPC boundary.
    A preparation failure releases the lease; a failure after that boundary
    remains fail-closed because the broadcast outcome may be ambiguous.

14. **Pending requests resolve first-action-wins** -
    `requests/pendingRequestResolution.ts` synchronously claims a transaction,
    signature, ERC-5792 batch, dapp connection queue, or cross-dapp batch before
    deferring any asynchronous work. Confirm and reject share the claim across
    popup/side-panel/full-page surfaces and across Bankr, private-key,
    seed-phrase, and legacy transaction routes. A terminal resolver removes the
    durable pending item before releasing its in-memory claim; every late
    reject/confirm checks for that tombstone and cannot overwrite the terminal
    result. Recoverable pre-effect failures remain pending and may retry.
    Editing/splitting shares that namespace, and a move into the cross-dapp
    batch claims both the source and destination atomically so it cannot race a
    direct submission.
    Unexpected exceptions retain the claim fail-closed because an external
    signer or RPC may have accepted an operation even when its response was
    lost. `processingTxIds` and `processingBundleIds` remain secondary guards,
    not the resolution boundary. No user-review prompt has periodic age-based
    expiry: transactions, signatures, ERC-5792 batches, cross-dapp batches,
    dapp connections, add-chain prompts, watch-asset prompts, and ERC-7715
    permission requests remain pending for the user's decision. Only
    pre-prompt transport claims and already-terminal response records retain
    bounded cleanup.
    Background transaction/batch processors and signature signers hold an
    effect lease after durable removal through their last-safe-point transport
    authorization check. The lease is released for provably pre-publication
    failures and definitive transport responses, but retained fail-closed when
    a signer or RPC response is lost after publication may have begun. Wallet
    reset owns a mutually exclusive global barrier
    before authentication or destructive storage awaits and returns a visible
    conflict instead of racing any active effect. Direct internal swap/bridge,
    atomic EIP-7702 swap, and sponsored-transfer signing/submission use the same
    barrier; fire-and-forget internal processors transfer ownership to an
    effect lease before their router claim is released.
    External pending records must retain Chrome-attested injected provenance,
    exact WalletConnect routing metadata, or an explicit service-worker-only
    `trustedInternal` marker; missing legacy provenance fails closed. Moved
    cross-dapp entries preserve that metadata, are cancelled by exact origin or
    session topic, and collectively commit captured revocation/termination
    epochs synchronously before submission so revoking source A while source B
    is still validating cannot leak A into the batch effect.

14a. **Bankr identity cannot drift after review** - A Bankr prompt stores a
    non-secret hash of the current encrypted API-key ciphertext generation.
    Final authorization requires the same generation for injected,
    WalletConnect, internal, and cross-dapp paths; old tagless Bankr prompts
    fail closed. Credential/address changes are verified by locally recovering
    a harmless personal-sign challenge, then written atomically. The extension
    permits only one newly added Bankr row because the key is wallet-wide;
    legacy multi-row profiles remain readable, while each submit preflight
    proves the key controls the pinned row before `/wallet/submit` is invoked.
    After that challenge, submit holds the wallet-secret operation lock,
    rechecks account + transport + credential generation, and starts fetch
    before releasing the lock. Credential rotation during the challenge cannot
    pass. Signatures are rechecked after signing and discarded if authority
    changed before release.

14b. **Local RPC broadcasts are authorization- and ambiguity-safe** - PK and
    seed transactions are prepared and signed once, then derive their hash
    locally from the serialized bytes. Immediately before the first raw RPC
    send, an after-sign hook re-resolves the pinned account and performs the
    final injected/WalletConnect authorization check (or the cross-dapp epoch
    commit) before beginning the effect. Revocation, navigation, disconnect,
    account removal, or reset during slow preparation therefore prevents the
    signed bytes from leaving the service worker. The wallet-secret operation
    lock spans preparation, final validation, and raw send, excluding account
    removal/conversion and auth-session mutations from that last boundary.
    Sync-send fallback retries
    only the identical serialized bytes. Once any raw send is attempted, a
    timeout or disconnect is never treated as proof of failure: tx history
    retains the deterministic hash with `broadcastUncertain`, receipt polling
    does not mark repeated unobserved reads as dropped, and ordered batch/swap/
    force-inclusion paths stop their higher-nonce tail. This avoids duplicate
    execution through a user retry while still allowing eventual receipt
    reconciliation.

    The force-inclusion audit domain keeps these boundaries independently
    reviewable: `singleLocal.ts` owns the final account/request check and
    sign-once broadcast; `batchLocalBroadcast.ts` owns sequential nonce order
    and tail halting; `singleOutcome.ts` and `batchLocalReceipts.ts` own durable
    ambiguous/pending recovery; and `receiptFinalizer.ts` owns the rule that an
    unobserved ambiguous hash is not proof of a dropped transaction. Stable
    `single.ts`, `batch.ts`, and `receiptPoller.ts` paths are export-only
    facades, so callers cannot bypass those focused implementations.

    Arbitrum uses the same reviewed local-account boundary but signs the exact
    child transaction before submitting `0x04 || signedTransaction` to the L1
    Inbox. Only the child hash and public Bridge delivery preimage are persisted;
    raw signed child bytes are not stored. The later trusted-UI-only force action
    runs behind the internal irreversible-operation/reset barrier, rechecks the
    local account immediately before broadcast, re-reads sequencer consumption
    and the strict on-chain deadline, and matches the saved preimage against the
    canonical L1 receipt before signing `SequencerInbox.forceInclusion`.

    Single hardware force inclusion reuses these protocol processors through the
    exhaustive raw-signer factory table. The capability table requires an
    explicit transport and batch decision for every account type; enabling a
    new raw signer without a factory fails compilation. Ledger, Trezor and GridPlus sign
    child/parent transactions outside the wallet-secret lock, with epoch/live
    session, exact account/address/device/path and cancellation checks before
    and after each device prompt. Final authorization and publication run under
    the lock; the later force action also rechecks eligibility and receipt after
    the prompt. The pending request remains reviewable until the parent approval.
    The final synchronous origin/topic epoch check rejects disconnect/reconnect
    during pre-send history writes or account reads.
    Initial parent hashes are persisted before send; post-send bookkeeping errors
    retain recovery ownership. Signed child bytes and hardware secrets are never
    persisted. Master/agent signing policy and reveal restrictions are unchanged;
    no new message route, permission, or storage key is added.

14c. **Remote signer responses are bounded and proven** - Bankr sign, submit,
    and job responses have deadlines and streamed byte limits. User-facing
    remote error text is control-character stripped and capped at 1,000
    characters. Personal-sign and typed-data signatures are locally recovered;
    submit responses must carry the reviewed signer, chain, and a valid hash.
    The effect guard becomes ambiguous only immediately before the irreversible
    submit fetch. Abort/timeouts or unprovable post-submit responses retain the
    lease and surface an outcome-unknown warning rather than a safe-to-retry
    cancellation message; HTTP 408/409/425/429 and 5xx are classified the same
    way. Bankr requests
    reject redirects to keep `X-API-Key` on the fixed API origin. Chat prompt
    submission also caps the prompt/body and validates its job ID. Sponsored-
    transfer relayer/premium responses use the same bounded-read and strict-
    schema rules.

14d. **Sponsored ERC-3009 ambiguity never creates a second spend** - Before
    the relay request starts, the exact nonce/signature payload is encrypted
    with the general vault key and committed to bounded
    `sponsoredTransferIntents` storage. An ambiguous timeout/disconnect retains
    that record without re-POSTing, signing another authorization, or exposing
    the normal gas-paid fallback. Status resolution requires two fixed Base
    RPCs to agree on USDC `authorizationState` at their exact finalized blocks;
    local wall time, RPC disagreement, and malformed storage all fail closed.
    Submitted/consumed results remain semantic dedupe markers until the trusted
    renderer acknowledges their stored intent ID. Account removal and reset
    share the sponsored-operation boundary and are blocked while any such
    record remains.

15. **RPC proxy restricts URL sources and methods** - `handleSafeRpcRequest` only accepts extension-configured RPC URLs and an explicit public read/simulation method allowlist. Signing, transaction/raw submission, debug/admin, and stateful filter-lifecycle methods are rejected in both the provider and service worker. A 15-second timeout limits slow endpoints. The inpage dapp-RPC fast path remains narrower: it only uses HTTP(S) JSON-RPC URLs discovered from the page itself, validates the chain with `eth_chainId`, forwards allowlisted non-critical reads, and falls back to the extension RPC on error or timeout.

16. **Injected signing intake requires a connected origin** - Before `sendTransaction` or `signatureRequest` creates pending state, `dapp/requestPolicy.ts` requires a top-level content-script sender, verifies that the sender frame still matches the current tab origin, canonicalizes the Chrome-attested origin, and checks an exact `dappPermissions` grant. Page-provided origins never authorize a request; failures return code `4100` through `txResult:*` / `sigResult:*`.

17. **Input length validation on user-facing strings** - Display names and group names are capped at 100 characters to prevent storage bloat from malformed inputs. Unknown message types are logged with `console.warn` for debuggability.

18. **Non-critical caches are fail-open** - Metadata/image caches (`tokenInfo:*`, `tokenLogo:*`, `ethShLabels:*`, `swapTokenList:*`, `cs:desc:*`, CoinGecko caches, `portfolioHoldingsCache`, `historyNftMetadataCache`, and `ensAvatarImageCache`) must never block wallet-critical storage writes. Cache writes are best-effort and bounded/expired entries are pruned by their owning cache or `storage/cachePruner.ts` through the stable root facade.

---
