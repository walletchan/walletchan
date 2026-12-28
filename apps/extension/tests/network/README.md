# Network and remote-content tests

This directory audits service-worker and renderer egress boundaries:

- `accountNameResolution.test.ts` checks account-name priority, verification, cache writes and forced refresh. `xnsResolution.test.ts` checks XNS syntax and forward lookup.
- `rpcResilience.test.ts` covers Ethereum selection, queueing, deduplication, review header reuse, fallback boundaries and failed estimates.
- `rpcHttpClient.test.ts` and `safeRpcForwarding.test.ts` cover configured RPC
  target policy, bounded JSON-RPC, redirects, credentials, and concurrency.
- `retiredChains.test.ts` checks pre-upgrade RPC exclusion, saved network
  cleanup, selection fallback and preservation of explicit custom networks.
- `boundedHttp.test.ts` freezes the shared deadline, byte, redirect, credential,
  referrer, and cache defaults.
- `architecture.test.ts` enforces the network domain, root cleanup, module-size
  ceilings, storage ownership, and RPC allowlist/egress constants.
- `apiEgress.test.ts` covers swap, bridge, and portfolio API redirect/body
  limits; `storageSecurity.test.ts` covers custom-network validation, including
  bounded local saved-RPC lists and approved dapp RPC promotion for hidden
  built-ins. `chains.test.ts` covers EIP-7702 discovery exclusions,
  independent testnet eligibility, default delegation and active-first,
  deduplicated endpoint-list normalization without changing runtime networks.
- `nftMetadataBoundary.test.ts` and `remoteImageRendererBoundary.test.ts` cover
  NFT metadata egress and safe renderer primitives. The privileged avatar
  fetch/decode/cache pipeline now has its own mirrored `../avatar/` audit map.

ENS gateway traffic has additional page/sender rules and therefore lives in
`../ensBrowsing/`. URL-to-browser navigation policy lives in `../navigation/`.

`blockNumberCompatibility.test.ts` covers normal and fallback reads (including
HTTP 400 JSON-RPC errors), explicit block pinning, invalid/missing latest blocks,
RPC failure diagnostics, private-data suppression and no submission replay.
