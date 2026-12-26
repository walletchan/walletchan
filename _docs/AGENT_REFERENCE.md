# Engineering reference

Use the heading routed from AGENTS.md. Update the relevant domain README for
file ownership. Keep this guide for reusable technical procedures.

## Commands

```bash
# Install dependencies
pnpm install

# Development
pnpm dev:extension         # Build extension in dev mode
pnpm dev:website           # Start website dev server at localhost:3000

# Build
pnpm build              # Build both extension and website
pnpm build:extension    # Full Chrome extension build (all manifest scripts; output: apps/extension/build/)
pnpm build:website      # Build website only; do NOT use this to verify extension reloads

# Extension-specific
pnpm zip                # Build + zip (for GitHub Releases)
pnpm zip:cws            # Build + zip (strips `key` defensively, for CWS upload)
pnpm lint               # Lint extension code
pnpm test:extension-ui  # UI architecture, facade, pure-model, and size guardrails

# Contracts live in https://github.com/walletchan/contracts

# Foundry library installation (ALWAYS use git submodules)
cd /path/to/contracts && forge install <org>/<repo>   # Do NOT use --no-git

# Release: use the PR-based workflow in _docs/PUBLISHING.md.

# Store artifacts (required after every extension version bump)
pnpm zip:cws            # Fresh Chrome Web Store zip + Firefox zip for store uploads
```

## Extension Architecture

The Chromium extension has 6 build targets (see `apps/extension/vite.config.*.ts`):

| Script        | Purpose                                            |
| ------------- | -------------------------------------------------- |
| main.js       | Popup/sidepanel UI (React app)                     |
| onboarding.js | Full-page onboarding wizard                        |
| inpage.js     | Injected provider (EIP-6963 + window.ethereum)     |
| inject.js     | Content script (bridges inpage ↔ background)       |
| background.js | Service worker (API calls, storage, notifications) |
| offscreen.js  | Chrome-only Ledger WebHID transport/signing document |

**Message flow**: Dapp → inpage.js → inject.js → background.js → the selected
local, Ledger, Trezor, Safe, or optional Bankr execution path

## Important Patterns

- **API key encryption**: AES-256-GCM with PBKDF2 (600k iterations)
- **Session caching**: Decrypted API key cached in background worker memory with auto-lock timeout
- **Network scope**: There is no wallet-wide network selector. Injected chain state belongs to each loaded tab/document; wallet flows and WalletConnect have their own selection. Shared `chrome.storage.sync.chainName` is still written by renderer/provider paths and seeds already-connected providers; unconnected pages expose Ethereum mainnet. Do not call this a global selected network or assume durable per-origin isolation. Pre-connection switch requests use normal connection approval before continuing. See [Chain State and Switching](./implementation/chains.md#chain-state-and-switching).
- **Transaction persistence**: Pending transactions survive popup close (stored in chrome.storage.local)
- **EIP-6963**: Modern wallet discovery alongside legacy window.ethereum
- **Shared contract constants**: `packages/shared/src/contracts.ts` is the single source of truth for `BASE_CHAIN_ID`, `BNKRW_TOKEN_ADDRESS`, `SBNKRW_VAULT_ADDRESS`, `BNKRW_POOL_ADDRESS`. Import via `@walletchan/shared/contracts`.

- **External lookups**: reuse one cached helper for each lookup (such as
  `getEthShLabels`, `fetchTokenInfo`, or `getCachedTokenLogo`) rather than making
  each surface issue its own request.
- **Arbitrary chain metadata**: use `getResolvedChainById(chainId, networksInfo)`
  for potentially custom chains. `getChainConfig(chainId)` only knows built-in
  chains and can return unknown names or empty icons.
- **Native asset metadata**: use `getNativeAssetMeta(chainId, networksInfo)` for
  symbols, names, decimals, and logos. Do not hardcode ETH/chain-icon fallbacks.

## Code Quality Guidelines

### File Size & Modularity

- **Keep implementation files under ~400 lines.** If a file approaches that
  limit, split it before adding more behavior. Do not treat 400 lines as a
  target. Generated data and frozen fixtures are the only routine exceptions.
- **Oversized composition roots are ratchets.** Existing transitional roots
  such as `txSimulation.ts` and `App.tsx` may remain
  above the limit only while being decomposed. Every change to one must keep or
  lower its enforced size budget and should extract policy rather than add more.
- **One concern per file.** Each module should have a clear, single purpose (e.g., `session/inMemoryCache.ts` owns decrypted capability state, `auth/walletUnlock.ts` owns unlock routing, and `authHandlers.ts` coordinates factor/credential/password mutations behind stable exports).
- **`background.ts` is a bootstrap invocation only.** It imports and invokes
  `background/bootstrap.ts`; route wiring, the ordered message pipeline, Chrome
  lifecycle behavior, authorization policy, storage work, and other business logic belong
  under `chrome/background/` or the owning domain, never inline in the entrypoint.

### Extension Domain Folder Contract

- **The `src/chrome/` root is not a general source directory.** Read
  `src/chrome/README.md` and `_docs/SECURITY_ARCHITECTURE.md` before adding or
  moving service-worker logic. New root
  files are allowed only for manifest/Vite entrypoints, documented compatibility
  facades, or genuinely cross-domain primitives.
- **Group related logic in a named domain folder.** If a feature has two or
  more implementation files—or is likely to grow—create or reuse a folder such
  as `auth/`, `mnemonic/`, `transactions/`, `walletConnect/`, or `bankr/`.
  Do not add a new flat family of prefixed files to `src/chrome/`.
- **Every domain folder needs a `README.md` audit map.** State each file's single
  responsibility, dependency direction, storage/network effects, public facade,
  and matching test folder. Keep this map current when files move.
- **Facades contain no policy.** A compatibility facade may re-export types and
  exact function identities so callers survive a move; it must not own storage,
  cryptography, authorization decisions, network effects, or new business logic.
- **Dependencies point inward.** Entry routers may depend on domain handlers;
  handlers may depend on policy/repositories; repositories and cryptographic
  transforms must not import routers. Use dependency injection for the rare
  cross-domain callback instead of creating cycles.
- **Mirror source domains under `tests/`.** Domain tests live in the matching
  subfolder with their own short `README.md`; shared frozen records and harnesses
  live only in `tests/fixtures/` and `tests/helpers/`. Keep the test root empty.
  `scripts/run-security-tests.mjs` discovers tests recursively.
- **The layout contract is a release gate.**
  `tests/security/chromeDomainLayout.test.ts` rejects unreviewed root files and
  source domains without mirrored source/test audit maps. Update its admission
  list only for a deliberate entrypoint, compatibility facade, or shared
  primitive—not merely to make a new flat implementation pass.
- **Moves must be behavior-neutral.** Preserve message names, storage keys,
  serialized shapes, export identities, and effect ordering. Add architecture
  tests for facade identity, forbidden dependencies, and module-size budgets in
  the same tranche as the move.

### Extension UI Domain Folder Contract

- **The flat `src/components/` root is an integration boundary.** Read
  `src/components/README.md` and `_docs/EXTENSION_UI_ARCHITECTURE.md` before
  adding or moving renderer code. New multi-file features belong in a named
  domain folder with a local `README.md` audit map.
- **Keep public imports stable during migration.** A root compatibility facade
  may preserve default/named exports and lazy-loading paths, but it contains no
  JSX, state, effects, styling, storage, message calls, or policy.
- **Composition roots compose.** `App.tsx`, pages, and feature screens choose
  routes and connect focused hooks/components. Reusable child presentation,
  pure formatting, and independent subscriptions belong in focused modules.
- **Colocate feature concerns.** Feature-only components, hooks, types, and
  models stay with their domain. Promote a hook to `src/hooks/` only when
  multiple unrelated domains use it.
- **Separate effects from presentation.** Hooks/controllers own one coherent
  Chrome/storage/network/timer lifecycle. Presentational components receive
  render-ready props and callbacks. Pure `model/` modules import no React,
  Chakra, Chrome, storage, DOM, or network code.
- **Protect the shared layers.** `components/ui/` is domain-free application
  grammar; `components/shared/` is genuinely cross-feature wallet
  presentation; `theme/primitives/` is token-driven visual atoms. None is a
  dumping ground for feature-specific behavior.
- **UI moves are behavior-neutral.** Preserve props/exports, route and lazy
  boundaries, request IDs/order, message shapes, effect ordering, focus/scroll
  restoration, popup-versus-sidepanel behavior, and all Bankr/private-key/seed
  phrase paths. Add or retain pure model, preview, and packaged QA coverage.
- **Architecture tests are release gates.** Keep
  `tests/ui/architecture.test.ts`, `tests/ui/moduleSizeBudget.test.ts`, domain
  READMEs, and ratcheting oversized-file budgets current as files move.

### Reuse Over Duplication

- **Compare sibling callers first.** Look for an existing component, hook,
  policy, cache or package export. Share the part that must change together.
  Ledger and Trezor share [transaction preparation](../apps/extension/src/chrome/hardware/transactionPreparation.ts)
  while each owns its session, cancellation and device cleanup. If a helper
  needs flags to reconstruct each caller's policy, narrow the extraction.
- **Search by behavior as well as name.** Check `useCachedAvatarSrc` and
  `useCachedAvatarMap` before adding image requests, `ERC20ApproveDisplay` for
  allowances, `useThemedToast` for feedback and `useStripTokens` for themed
  controls. Compare loading, fallback and accessibility behavior before
  substituting a similarly named component.
- **Keep simple paths direct.** Derive types from runtime constants. Skip
  forwarding layers without an adapter or compatibility role. Use comments
  to explain non-obvious constraints. Before dropping a guard, find where the
  input is validated, including messages, stored records and remote data.
- **Challenge removals.** Check Next.js routes, manifest entries, build
  scripts, Firefox replacements, lazy imports and package exports even when
  no static imports remain. Trace known desktop and fork consumers. Check
  old persisted records before retiring migrations. Preserve public entry
  points that callers still need. Flag unverified consumers.
- **Avoid import cycles.** When a lower layer needs a caller's operation,
  pass it in. [Session restoration](../apps/extension/src/chrome/session/restoration.ts)
  accepts an unlock callback so it can stay independent of auth handlers.

### Cleanup and audits

- For a full audit, inventory source and tests before dividing work. Record
  which files were read in full, including new files outside the index.
  Reconcile assignments and gaps before claiming coverage. Search hits help
  locate callers but cannot establish full coverage.
- For each proposed removal, name the strongest reason to keep it and check
  that path. If an independent review is requested, give the reviewer the
  location, proposed change and suspected contract. Resolve objections
  against the current tree. Keep uncertain public or persisted contracts
  out of mechanical cleanup.
- Group findings by the behavior that could break. Give file locations,
  evidence and a verification plan. Separate lines that can be deleted
  outright from estimates that require replacement code. Keep excluded
  items out of later batches even when they touch the same file.

### Regression tests

- **Name the failure the test catches.** Change the input or state in each
  matrix case. A signer name used only in the assertion message adds no
  coverage. Exercise the real helper and mock its external effects. For a
  bug fix, reproduce the failure against the old behavior when feasible.
- **Assert observable effects.** Compare outputs, arguments and call order
  before and after a refactor. Assert both calls occurred before comparing
  their positions. Check what must never happen too. A synchronous `false`
  from a handled [background message](../apps/extension/src/chrome/background/messagePipeline.ts)
  must stop later handlers. A valid cached miss should issue zero fetches.
- **Control timing explicitly.** For quotes, previews and account-scoped
  data, start A, switch to B, resolve B, then complete or reject A.
  Check what the user can submit throughout. A stale result must never
  restore old data, clear a newer error or enable the wrong action. Use a
  deferred promise so the test controls the order without sleeps.
- **Reuse setup without hiding differences.** Check [extension test helpers](../apps/extension/tests/helpers/)
  for storage and deferred promises. Keep distinct failure, timing and teardown
  behavior visible. Reserve source checks for structural contracts such as
  dependency boundaries and size budgets.
- **Report what ran.** Distinguish a scan from a full read and focused
  reruns from a passing suite. For cleanup, separate reproduced bugs, test
  gaps and refactor risks. Name the behavior at risk. Count overlapping
  estimates once and measure actual net savings against the starting tree,
  including new helpers, tests and docs.

### Naming & Organization

- **Handler files**: use `*Handlers.ts` for a stable multi-operation facade and
  specific role names inside a domain (`requestIntake.ts`, `confirmation.ts`,
  `repository.ts`, `statusRouter.ts`).
- **State/cache files**: descriptive names (e.g., `sessionCache.ts`, `pendingTxStorage.ts`)
- **Utility files**: `*Utils.ts` (e.g., `cryptoUtils.ts`)
- **Keep related functions together** - if functions share state (like in-memory Maps), they belong in the same module, inside the owning domain folder.

### When Adding New Features

- Place new message handlers in the owning domain, not in `background.ts`.
- Add the message type to exactly one focused `chrome/background/*Router.ts`,
  classify its audience explicitly in `messageAccessPolicy.ts`, and compose the
  router through the background message pipeline. Do not recreate a residual
  switch or import domain implementations into the entrypoint.
- If a feature doesn't fit an existing domain, create a focused domain folder
  and audit map rather than growing an unrelated module or the `chrome/` root.
- Before adding code to a file above 300 lines, identify the extraction seam
  first. Reviewability and a linear security story take precedence over fewer files.

## Development Practices

### Environment Variables

**When adding or using new environment variables in any app**, always update (or create) the `.env.example` file in that app's directory. This ensures developers know what env vars are needed.

### Storage/Encryption Changes

**CRITICAL**: Chrome extensions auto-update silently — users on ANY previous version will receive new code. Before adding, removing, renaming, or changing the shape of ANY `chrome.storage` key, you **MUST**:

1. **Read [`_docs/STORAGE.md`](./STORAGE.md)** — full reference of every key, its shape, and which version introduced it
2. **Read [`_docs/PUBLISHING.md`](./PUBLISHING.md)** — migration rules, how to write an idempotent migration, and the pre-release storage checklist
3. **Write an idempotent migration** in the focused install/update lifecycle
   module registered by `background/composition/lifecycle.ts` if old users would break without one;
   do not put migration logic inline in the entrypoint
4. **Update `_docs/STORAGE.md`** with any new/changed keys and their version

Failure to do this **will brick the extension** for existing users (they get stuck in an onboarding loop or lose data).

Additional checks when modifying storage:

1. **Audit ALL read AND write paths** - grep for storage key names (`encryptedApiKey`, `encryptedApiKeyVault`, etc.)
2. **Check every file** that touches the data - follow the owning router/composition/domain paths; renderer settings surfaces can also save directly
3. **Common mistake**: updating read paths but forgetting write paths in different files/handlers

### Key Storage Locations

| Key                       | Purpose                                           |
| ------------------------- | ------------------------------------------------- |
| `encryptedApiKeyVault`    | API key encrypted with vault key (current format) |
| `encryptedApiKey`         | API key encrypted with password (legacy format)   |
| `encryptedVaultKeyMaster` | Vault key encrypted with master password          |

**Rule**: Check `cachedVaultKey` to determine which system is active before saving API keys.

### User-Reported Anomalies

When a user reports something unexpected (like a wrong value appearing):

- Don't dismiss it - trace the full data flow
- Ask: "Where does this value come from? What code path could produce it?"
- The anomaly is often a symptom of a deeper storage/migration issue

### Website Pages with Wagmi/RainbowKit Hooks

**CRITICAL**: Any website page (`page.tsx`) that uses wagmi hooks (`useAccount`, `useChainId`, `useReadContract`, etc.) or RainbowKit components (`ConnectButton`) will **fail on Vercel** during `next build` static prerendering with `WagmiProviderNotFoundError`.

**Required pattern** for new pages that use wagmi:

1. Put all page content in a separate `"use client"` file (e.g., `MyPageContent.tsx`)
2. Make `page.tsx` a **Server Component** that imports the content and exports `force-dynamic`:

```tsx
// page.tsx (Server Component — no "use client")
import MyPageContent from "./MyPageContent";

export const dynamic = "force-dynamic";

export default function MyPage() {
  return <MyPageContent />;
}
```

**Why**: `next build` statically prerenders pages at build time. Even though `WagmiProvider` is in the layout, wagmi's config initialization can fail during Node.js prerendering. `force-dynamic` skips prerendering entirely. These pages are inherently dynamic (wallet state) so there's no benefit to static generation.

**Existing pages using this pattern**: `migrate`, `admin`, `coins`, `stake`, `verify`

**Note**: Pages that only import child components using wagmi (like `swap/page.tsx` importing `SwapCard`) don't need this — only pages that directly use wagmi hooks in the page file itself.

### Adding New Website Subdomains

When adding a new page that should be accessible via a subdomain (e.g., `foo.walletchan.com`), you must update **four things**:

1. **Add a `beforeFiles` rewrite** in `apps/website/next.config.js` to map the subdomain to the route:
   ```js
   { source: "/:path((?!_next|api|images|og|screenshots).*)", has: [{ type: "host", value: "foo.walletchan.com" }], destination: "/foo/:path*" }
   ```
2. **Add a redirect** in `apps/website/next.config.js` from the old `bankrwallet.app` subdomain:
   ```js
   { source: "/:path*", has: [{ type: "host", value: "foo.bankrwallet.app" }], destination: "https://foo.walletchan.com/:path*", permanent: true }
   ```
3. **Add the route to the subdomain registry** in `apps/website/app/lib/siteRouting.ts`:
   ```ts
   { path: "/foo", subdomain: "foo.walletchan.com" }
   ```
   This is the single source of truth for client-side subdomain routing. All navigation helpers (`resolveHref`, `useSiteNav` hook, `getBasePath`) derive from this array.
4. **Add the subdomain in Vercel** project domain settings.

**Existing subdomains**: `os`, `stake`, `migrate`, `compare`, `mainnet`, `admin`

### Cross-Subdomain URL Routing

**CRITICAL**: Never construct subdomain URLs manually or use raw `window.location.hostname` checks for routing. Always use the centralized routing helpers:

- **`useSiteNav()` hook** (`apps/website/app/lib/useSiteNav.ts`) — for React components. Provides:
  - `href(path)` — resolves any internal path to the correct URL (handles localhost vs subdomain vs main site)
  - `homeHref` — logo/home link (`"/"` on localhost, `"https://walletchan.com"` on subdomains)
  - `isOnPage(route)` — checks if on a specific page (works with both pathname and subdomain)
  - `getRouteBasePath(route)` — returns `""` on own subdomain, `"/os"` etc. elsewhere
  - `isLocalhost`, `isOnSubdomain`, `currentRoute`
- **`siteRouting.ts`** (`apps/website/app/lib/siteRouting.ts`) — pure functions for non-React code. Same logic, takes `hostname` as parameter.

**Examples:**
```tsx
// In a component on any page/subdomain:
const { href, homeHref, isOnPage } = useSiteNav();
<Link href={href("/stake")}>Stake</Link>        // → "/stake" on localhost, "https://stake.walletchan.com" on prod
<Link href={href("#install")}>Install</Link>     // → "#install" on homepage, "https://walletchan.com/#install" on subdomains
<Link href={homeHref}>Home</Link>                // → "/" on localhost, "https://walletchan.com" on subdomains
const isOnStake = isOnPage("/stake");            // → true on /stake path OR stake.walletchan.com
```

## Railway Deployment

Only `apps/domain-reputation` remains deployed from this monorepo. Use its
Dockerfile and `railway.toml`; see [`_docs/RAILWAY.md`](./RAILWAY.md).

## Testing Extension Changes

1. `pnpm build:extension`
2. Go to `chrome://extensions`
3. Click refresh icon on WalletChan card
4. Test in a dapp (e.g., app.aave.com)

Always run the full `pnpm build:extension` before reloading the unpacked
Chrome extension. Do not use package-level partial builds such as
`pnpm --filter @walletchan/extension build:web` for reload testing: they only
refresh part of `apps/extension/build/` and can leave manifest-referenced
scripts like `static/js/inject.js`, `static/js/inpage.js`, or
`static/js/background.js` missing or stale.

## Other workspace references

The website has separate guides for [Apps](./APPS.md), [Coins](./COINS.md),
[Swap](./SWAP.md) and [indexer integration](./INDEXER.md). The
[public CDP skill](https://github.com/apoorvlathey/walletchan-skill)
is maintained in its own repository.
