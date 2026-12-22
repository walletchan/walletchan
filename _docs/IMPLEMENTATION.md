# Extension implementation map

Use the row that matches the change. Open the relevant heading in its guide,
then trace the live entry point, owning module and tests. These guides document
behavior. Domain READMEs own file inventories and dependency direction.

```sh
# Run from the repository root. Substitute the handler, storage key or feature.
rg -n -i 'confirmTransactionAsync|accountTypePolicy' _docs/implementation
rg -n '^#{2,4} ' _docs/implementation/sessions.md
```

## Identity, authority and onboarding

| Starting point | Follow this path |
| --- | --- |
| Account types | [Capabilities and account-type extension checklist](./implementation/overview.md#account-type-extension-checklist) for signer policy, authorization and regression scope. |
| Account selection | [Add account, seed groups, Send entry selection, address synchronization and routing](./implementation/accounts.md) and [local accounts](./PK_ACCOUNTS.md). |
| Hardware | [Ledger architecture](./implementation/accounts.md#ledger-architecture), [WebHID release rules](./LEDGER.md) and [Trezor architecture](#trezor-architecture). |
| First run | [Onboarding, RPC selection, installation and rollback](./implementation/onboarding.md). |
| Encryption | [Vault keys, password migration and passkey unlock](./implementation/vault.md) and [passkey details](./PASSKEY_BIOMETRIC.md). |
| Session authority | [Agent password, auto-lock and credential mutations](./implementation/sessions.md) and [native restoration and wallet-surface lease](./implementation/sessions.md#native-session-restoration-and-wallet-surface-lease), including Handlers with Session Restoration. |
| Safe multisig | [Discovery, proposals, owner signing and warnings](./implementation/safe.md) and [Safe accounts](./SAFE_ACCOUNTS.md). |
| Safe Bunker | [Creation, journal, transactions, swaps and recovery](./implementation/bunker.md), [implementation](./SAFE_BUNKER_IMPLEMENTATION.md), [derivation](./SAFE_BUNKER_DERIVATION.md) and [ERC-4337](./SAFE_BUNKER_4337.md). |
| Shield | [Public/private Home, Privacy Pools, proof lifecycle and exits](./implementation/privacy.md) and [release gates](./PRIVACY_POOLS_HANDOFF.md). |

### Trezor architecture

Follow the [background adapter and release checks](./implementation/accounts.md#trezor-architecture),
[Trezor guide](./TREZOR.md) and [dependency review](./TREZOR_DEPENDENCY_REVIEW.md)
for Connect, Suite, supported methods, transport changes and device QA.

## Requests, signing and execution

| Starting point | Follow this path |
| --- | --- |
| Dapp ingress | [EIP-6963 discovery, connection permissions and quota recovery](./implementation/provider.md). |
| WalletConnect | [Pairing, namespaces, pending requests, result delivery, telemetry and reset](./implementation/walletconnect.md). |
| Message types | [RPC proxy, pending review, cancellation, responses and message tables](./implementation/messages.md). |
| Transaction flow | [Intake, replacement, async confirmation, receipts, sync send and asset changes](./implementation/transactions.md). For gas edits audit [all confirmation surfaces](./TX_CONFIRMATION.md). |
| Simulation and gas | [Permission changes, estimates and fee tokens](./implementation/simulation.md), [asset changes](./ASSET_CHANGES_SIMULATION.md), [fee validation](./GAS_FEE_VALIDATION.md) and [gas abstraction](./GAS_ABSTRACTION.md). |
| Signing | [Signature requests, SIWE, EIP-712 and Bankr typed-data chains](./implementation/signatures.md). |
| Decoding | [Calldata, clear signing, CoW, ERC-7710/7715, contract creation and Tenderly](./implementation/calldata.md), [decoder](./CALLDATA.md) and [descriptors](./CLEAR_SIGNING.md). |
| Batches | [Bundle status](./implementation/activity.md#erc-5792-bundle-status-storage), [ERC-5792](./ERC5792.md), [dapp integration](./ERC5792-DAPP-SUPPORT.md) and [EIP-7702](./7702.md). |
| Activity | [Notifications, transaction and signature history, storage locks and export](./implementation/activity.md). |
| Recovery | [Arbitrum delayed inclusion](./implementation/recovery.md), [Arbitrum transport](./ARBITRUM_FORCE_INCLUSION.md) and [OP Stack](./L2_FORCE_INCLUSION.md). |

## Assets, networks and external data

| Starting point | Follow this path |
| --- | --- |
| Tokens | [Holdings, verification, DeFi debt, shared token catalog, icons and snapshots](./implementation/portfolio.md) and [indexer](./INDEXER.md). |
| Send | [Token transfer, contacts and ENS change warnings](./implementation/transfers.md) with [entry selection](./implementation/accounts.md#send-entry-selection). |
| Multi-token Send and Swap | [Review plans and execution](./implementation/transfers.md#multi-token-send-and-swap) and [security boundaries](./security/reviews.md#multi-token-reviews). |
| Swap and bridge | [Quotes, metadata, sequential hardware execution and cross-chain status](./implementation/swaps.md), [Swap](./SWAP.md) and [Bridge](./BRIDGE.md). |
| WCHAN | [In-wallet staking and approval routing](./implementation/staking.md). |
| Supported chains | [Registry, custom chains, developer RPC, CoinGecko and account restrictions](./implementation/chains.md), [add chain](./ADD_CHAIN.md) and [chain research skill](../.agents/skills/walletchan-chain-research/SKILL.md). |
| Chain state and switching | [Current state ownership, embedded dapps, connection-first approval and privacy](./implementation/chains.md#chain-state-and-switching). |
| Name service | [ENS, Basename, WNS, GNS, Mega, XNS, ERC-7828 and avatar safety](./implementation/identity.md). |
| External service URL ownership | [Fixed destinations, generated endpoints and exceptions](./implementation/services.md). |
| Browsing and chat | [dapp3 ENS browser](./implementation/browser.md), [Bankr chat](./CHAT.md) and [Bankr API](./bankr-skills/bankr/SKILL.md). |

## Renderer, worker and packaging

| Starting point | Follow this path |
| --- | --- |
| Architecture | [Domain boundaries, errors and React state](./implementation/architecture.md), [background dependencies](./SECURITY_ARCHITECTURE.md) and [UI modules](./EXTENSION_UI_ARCHITECTURE.md). |
| Popup and sidepanel | [Capability detection, positioning, request layout, Home and reset](./implementation/layout.md). |
| Theme engine | [Selection, bootstrap and mobile screen layer](./implementation/theme.md), [theme engineering](./THEME.md) and [styling API](./STYLING.md). |
| Preview and audio | [Preview harness and interaction sounds](./implementation/preview.md) and [preview tooling](./EXTENSION_PREVIEW.md). |
| Build | [Manifest and build configuration](./implementation/build.md), [development](./DEVELOPMENT.md), [Firefox](./FIREFOX.md) and [publishing](./PUBLISHING.md). |
| Audit | [Universal checks and security domains](./SECURITY.md) and [storage schema](./STORAGE.md). |

For a behavior change, revise the owning section in `_docs/implementation/`.
Add a map entry only when an existing route cannot locate the topic. Avoid
session notes, file trees and repeated design rules. The old
[directory snapshot](./implementation/files.md) is for historical lookup only.
