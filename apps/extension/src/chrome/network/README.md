# Network infrastructure audit domain

- `boundedHttp.ts` owns shared response deadlines, byte ceilings, redirect
  rejection, and credential/referrer-free HTTP consumption.
- `rpcClient.ts` owns configured-RPC URL/SSRF policy, bounded viem transport,
  direct JSON-RPC envelopes and probe limits.
- `rpcScheduler.ts` queues bounded requests by priority and paces Ethereum public hosts.
- `walletRpcReads.ts` shares pending reads and restricts Ethereum failover to approved wallet methods.
  A review height may join its matching in-flight latest header. No result persists.
- `safeRpcForwarding.ts` owns the exact provider/WalletConnect read-method
  allowlist and configured-endpoint forwarding boundary.
- `proxyResolver.ts` performs bounded configured-RPC proxy-slot discovery.
- `customNetworkValidation.ts` validates custom names, active and saved RPCs,
  explorers, chain IDs, and native-currency metadata without storage access.
- `networkRepository.ts` alone reads/writes the released `networksInfo` and
  `chainName` sync-storage state and owns its mutation lock key.
- `rpcHistoryRepository.ts` alone reads/writes the bounded, Settings-only
  `networkRpcUrls` local-storage record of named endpoint objects keyed by
  decimal chain ID, migrates a custom network's history when its chain ID
  changes, and decodes the released string-array shape.
- `impersonatedRpcPolicy.ts` resolves the exact selected endpoint's developer
  opt-in without broadening runtime RPC selection.
- `networkPolicy.ts` owns pure chain-ID lookup, visibility fallback, and typed
  mutation results.
- `networkMutations.ts` serializes ensure/add/update/hide/delete operations and
  keeps the active `rpcUrl` separate from its bounded Settings-only history.
- `dappNetworkApproval.ts` applies a confirmed EIP-3085 request under the same
  network lock. Existing hidden chains are unhidden without replacing their
  identity metadata, the approved RPC becomes active, and prior endpoints stay
  available in Settings.

There are no root compatibility facades for these internal boundaries. Imports
must point directly into this domain. URL validation must remain at final egress
as well as configuration time; redirects, ambient credentials/referrers,
unbounded bodies, unconfigured provider targets, and remote-to-private pivots
fail closed.

The shared `lib/builtInRpcDefaults.ts` compatibility helper upgrades exact retired
shipped RPC defaults during `normalizeNetworksInfo`. Current case: Ethereum Sepolia
dRPC → PublicNode. Background reads resolve it immediately; the existing locked
`ensureNetworksInfo` path persists it idempotently. Custom endpoints and history
are preserved. Do not add a separate Bunker-only endpoint override or fallback.

`secureHttpTransport` keeps block-height compatibility on the selected endpoint:
failed `eth_blockNumber` reads use `eth_getBlockByNumber("latest", false)` and
validate its number. Explicit state pinning and all safety checks are unchanged.
This is method compatibility, not endpoint failover. `rpcDiagnostics.ts` owns
fixed public error categories; Bunker UI errors never include raw RPC text.
