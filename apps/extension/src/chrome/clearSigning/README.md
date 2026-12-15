# Clear-signing audit domain

This domain resolves public ERC-7730 descriptors and builds optional,
human-readable transaction-history metadata. It never owns credentials,
authorization, signing, or broadcast.

The handler checks the existing preference before any resolution.
`registryStore.ts` selects the newest valid local data. Only the lifecycle
alarm calls refresh. `descriptorClient.ts` supplies bundled and bounded HTTP
transport and a separate IndexedDB repository. `registry.ts` verifies the
checksum and deployment bindings before indexing candidate formats.

Direct local matches win. `descriptorResolver.ts` falls back to configured RPC
proxy discovery and local implementation lookup. Each proxy binding extends
a clone. Legacy `cs:desc:*` records are ignored and purged on opt-out.
Activity still prioritizes approvals, transfers and native sends before
ERC-7730. Optional history enrichment never gates execution.
