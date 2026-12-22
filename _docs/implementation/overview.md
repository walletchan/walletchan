# Wallet accounts and capabilities

## Overview

WalletChan account models are classified in
[accountTypePolicy.ts](../../apps/extension/src/chrome/accounts/accountTypePolicy.ts).

1. **Private Key Accounts** - Standard wallets with local key storage for transaction signing
2. **Seed Phrase Accounts** - BIP39/BIP44 groups whose derived keys sign locally
3. **Ledger Accounts** - Hardware-backed accounts that sign on a connected Ledger in Chromium
4. **Impersonator Accounts** - View-only addresses that cannot sign; a
   per-RPC developer opt-in may submit their reviewed transactions to a fork
   node with `eth_sendTransaction`
5. **Safe Accounts** - Existing Safe multisig contract accounts whose proposals
   are approved or executed by linked eligible owner accounts
6. **Trezor Accounts** - Hardware-backed accounts using the Chromium background Connect 10 adapter
7. **Bankr API Accounts** - Optional remote-signing accounts that execute
   supported transactions through the Bankr API
8. **[Safe Bunker](./bunker.md)** - Chain-bound contract accounts that require
   master authorization and rotate the owner during execution
9. **[GridPlus](../GRIDPLUS.md)** - Chromium builds support Lattice1
   pairing and signing through the authenticated offscreen document. The
   encrypted pairing pins an optional self-hosted relay URL. Reconnecting
   verifies the existing account and returns to review. Firefox
   builds retain public account metadata without enabling the device transport.

This document describes the core architecture and transaction handling implementation.

This workspace contains the extension, website, docs, domain reputation service,
and their local shared packages.

### Account-type extension checklist

`chrome/accounts/accountTypePolicy.ts` owns general direct-signer classification.
Its `ACCOUNT_TYPE_CAPABILITIES` table uses `satisfies Record<AccountType, ...>`:
adding a type in `chrome/types.ts` fails typechecking until its capability row is
declared. `DirectSigningAccountType` and `DirectSigningAccount` derive from the
literal table, rather than maintaining another union of signer names.

`requests/pinnedRequest.ts:isRequestSigningAccount` and
`walletConnect/sessionPolicy.ts:isSigningAccount` are compatibility aliases of
the same `isDirectSigningAccount` guard. Pending-account resolution, shared
signature confirmation types, and `signatures/externalTypedData.ts` use this
classification. Thus declaring a future hardware EOA as a direct signer also
includes its stored address in external V3/V4 verifier protection. The request's
pinned signer remains protected independently. Safe, Safe Bunker and impersonator
records are not direct signers; imported-Safe owner signatures remain available.

Trezor participates in this shared direct-signer policy and external EIP-712
verifier protection. Its core force-inclusion capabilities remain disabled.
`hardware/accountCapabilities.ts` owns the broader per-feature support matrix;
Ledger retains single force inclusion and Bankr retains atomic approval cleanup.
Direct in-extension swaps and bridges use ordered individual hardware approvals
and broadcasts for Ledger and Trezor. They never enter the batching paths.

When adding a future account type:

1. Add its `AccountType` and `Account` model and choose its core capability row.
   Reuse the shared guard/types; do not duplicate the general signer list.
   Explicitly set `forceInclusion` (`"raw"`, `"bankr"`, or `false`) and
   `forceInclusionBatch`. Raw support also requires a factory in the exhaustive
   `RAW_FORCE_INCLUSION_SIGNERS` table (`forceInclusion/rawSigner.ts`). The mapped
   table forces a compile error for a newly enabled raw account without a
   signer implementation; UI support follows the central capability table.
2. Implement and review signer transport, device binding, session/master/agent
   authorization, persisted request shapes, method/chain support, and final
   signature/transaction release gates. Classification alone grants none of these.
3. Choose Safe owner/executor/fee-token capabilities in the separate exhaustive
   `safe/accountTypePolicy.ts` matrix and review other feature-specific limits.
4. Run account-capability, signature, pending-request, WalletConnect, and Safe
   tests for every signer type; verify self/other-EOA rejection and imported-Safe
   acceptance. Add hardware QA where applicable and rebuild the full extension.

`tests/accounts/accountTypePolicy.test.ts` compiles isolated copies of the real
account model and policy with a synthetic future type: a missing capability row
must fail, and its declared capability determines the derived signer type.

**Related Documentation:**

- [SECURITY.md](../SECURITY.md) - Security audit guide, threat model, and pre-commit checklists
- [SECURITY_ARCHITECTURE.md](../SECURITY_ARCHITECTURE.md) - Audit map, critical module boundaries, and safe refactor sequence
- [PK_ACCOUNTS.md](../PK_ACCOUNTS.md) - Private key accounts implementation (security, signing, storage)
- [LEDGER.md](../LEDGER.md) - Ledger WebHID/offscreen architecture, storage, signing, and support boundaries
- [CHAT.md](../CHAT.md) - Chat feature implementation (AI conversations with Bankr agent)
- [CALLDATA.md](../CALLDATA.md) - Calldata decoder UI (rich param components, type routing, unit conversion)
- [STYLING.md](../STYLING.md) - Token vocabulary and component primitives
- [THEMING_PRD.md](../THEMING_PRD.md) - Theme engine architecture, token contract, phased rollout history
- [PRIVACY_POOLS_PRD.md](../PRIVACY_POOLS_PRD.md) - Proposed Shield integration, custody boundary, proving architecture, recovery, and rollout gates
- [PRIVACY_POOLS_SEPOLIA_TEST.md](../PRIVACY_POOLS_SEPOLIA_TEST.md) - Unpacked-extension manual Sepolia rehearsal and expected wallet-type outcomes
- [PRIVACY_POOLS_MAINNET_TEST.md](../PRIVACY_POOLS_MAINNET_TEST.md) - Production deployment pins, live read-only evidence, build-profile checks, and value-bearing smoke gates
- [PRIVACY_POOLS_HANDOFF.md](../PRIVACY_POOLS_HANDOFF.md) - Current dual-profile progress, recent proof-signal correction, automated baseline, and ordered next steps
