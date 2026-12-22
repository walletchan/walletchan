# External service ownership

## External service URL ownership

`apps/extension/src/constants/externalUrls.ts` owns shipped fixed API/service
endpoints, RPC/explorer defaults, token image URLs, external links, and hosted
ENS/GNS/web3 gateway builders. Consumers import constants/builders rather than
embedding a service origin. `chainRegistry.ts` retains chain capabilities and
metadata, using `BUILT_IN_CHAIN_URLS`; generated `knownChains.generated.ts`
uses `KNOWN_CHAIN_URLS`. `pnpm regen-chains` updates the marked generated URL
section and its metadata consumer together; curated generation overrides read
that central snapshot.

User-configured RPCs, Safe-config-discovered URLs, dapp-supplied links, and
resolved token/avatar metadata remain dynamic and retain their existing
validation. Syntax-only URLs (SVG namespaces, parsing sentinels), documentation
comments, UI placeholders, and development/QA fixtures are not service endpoint
definitions. SDK-owned relay/default URLs and browser manifest permission
patterns remain owned by their SDKs/manifests.

`tests/network/externalUrls.test.ts` scans shipped TypeScript/TSX syntax for
fixed HTTP(S)/WebSocket destinations, embedded help links, and hosted gateway
templates outside the registry. Add new service definitions to the registry;
do not expand test exclusions to accommodate another endpoint.
