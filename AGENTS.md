# WalletChan

Run pnpm at the workspace root. The extension lives in `apps/extension`.

## Start at the change

Check the working tree and preserve existing work. Trace the entry point,
closest working equivalent and tests. For anomalies follow the value from
source through persistence to display. Read the guides for each affected area.

| Task | Required context |
| --- | --- |
| Extension UI, including a new screen or review | [UI skill](.agents/skills/walletchan-ui/SKILL.md), [DESIGN.md](DESIGN.md) and the matching surface guides. See the workflow below. |
| Adding, moving or splitting renderer components, hooks, models or folders | [Component map](apps/extension/src/components/README.md), [UI architecture](_docs/EXTENSION_UI_ARCHITECTURE.md) and [renderer rules](_docs/AGENT_REFERENCE.md#extension-ui-domain-folder-contract). |
| Wallet behavior, messages, background, storage or crypto | Use the [implementation map](_docs/IMPLEMENTATION.md) to read the affected sections. For new or moved worker logic, read the [Chrome map](apps/extension/src/chrome/README.md), [security architecture](_docs/SECURITY_ARCHITECTURE.md) and [domain rules](_docs/AGENT_REFERENCE.md#extension-domain-folder-contract). |
| New signer or account type | Follow the [account-type checklist](_docs/implementation/overview.md#account-type-extension-checklist) and run `tests/accounts/accountTypePolicy.test.ts` plus the signer matrix below. |
| New or updated chain | [Chain research skill](.agents/skills/walletchan-chain-research/SKILL.md) and [chain registry](_docs/ADD_CHAIN.md). |
| Theme tokens or shared recipes | [Styling API](_docs/STYLING.md) and [theme engineering](_docs/THEME.md). |
| Public docs | Read the [writing skill](.agents/skills/walletchan-docs/SKILL.md) before drafting or editing. See [docs app](apps/docs/README.md). |
| Website | [Website](_docs/WEBSITE.md), [DESIGN.md](DESIGN.md) and equivalent live page. For wagmi, pages or routing see [website rules](_docs/AGENT_REFERENCE.md#website-pages-with-wagmirainbowkit-hooks). |
| Build, development, Firefox or Railway | [Development](_docs/DEVELOPMENT.md), [commands](_docs/AGENT_REFERENCE.md#commands) and the relevant [Firefox](_docs/FIREFOX.md) or [Railway](_docs/RAILWAY.md) guide. |
| Version, migration or release | [Publishing](_docs/PUBLISHING.md). Generate fresh store artifacts via `pnpm zip:cws` after every extension version bump. |
| Learn from a session or chat feedback | [Run walletchan-retro](.agents/skills/walletchan-retro/SKILL.md). |

## Extension UI workflow

1. Follow the UI skill even without skill discovery. Start with
   `pnpm ui:context <family>`. Use `--focus` for additional surfaces.
2. Map multi-screen work before editing. Trace shared callers, tabs, errors,
   exits and downstream results. Keep the same acceptance cases through
   delegation and handoff. Prefer the existing component and data path.
3. Run `pnpm ui:review` per the skill. Inspect the actual changed path beside
   its working equivalent. Verify fixes across affected callers. For new
   transaction behavior include Activity, Details and reopen. Report gaps.

## Wallet safety

- Block production WalletChan API traffic in tests, including workers. Fail on unexpected calls. Use fixtures unless live testing is explicitly requested.

- Preserve non-custodial choice. Justify any new block, hidden option or
  consent step with a user requirement, protocol constraint or wallet safety
  invariant. For advisory risks show a contextual warning. Preserve existing
  authorization, validation and required consent.
- For changes touching transactions, signatures or authentication, test **all
  five signing wallet types** across their distinct paths. Cover private key,
  seed phrase, Ledger, Trezor and Bankr API. Ledger and Trezor require real
  devices in addition to automated no-device tests. Mark device QA pending
  until performed. Test Safe proposals and eligible linked owners separately.
  [Safe Bunker](_docs/security/bunker.md#phrase-and-authority) operations require
  live master authority. Agent sessions cannot execute them.
- Keep impersonators view-only. Never sign for them or submit through a
  signer. Preserve the explicit [developer fork RPC exception](_docs/implementation/chains.md#runtime-chain-resolution)
  and its review checks. Test reject-only paths.
- Agent passwords must support authorized signing for every signer type.
  They cannot reveal private keys or modify credentials/accounts. Use shared
  `isDirectSigningAccount` and the exhaustive capability table. Preserve
  pinned-account, authorization, expiry and release checks.
- For credential handlers follow [session restoration](_docs/implementation/sessions.md#native-session-restoration-and-wallet-surface-lease).
  A live passkey session can lack a plaintext password. Restore only a missing
  coherent capability generation through the central primitive, then reread
  the operation capability before capturing the auth epoch.
- Before changing any `chrome.storage` key or persisted shape, read
  [Storage](_docs/STORAGE.md), [migration and release checks](_docs/PUBLISHING.md)
  and [storage rules](_docs/AGENT_REFERENCE.md#storageencryption-changes).
  Audit every reader and writer across silent upgrades. Implement required
  idempotent migrations in the owning lifecycle module and document versions.
- For gas or fees audit [every confirmation surface](_docs/TX_CONFIRMATION.md).
  Check `isNonAtomic`, `onGasEstimates` and `onValidityChange` where used.
  Verify that signing applies the reviewed overrides.
- Own fixed extension links, services, gateways and RPC/explorer defaults in
  `apps/extension/src/constants/externalUrls.ts`. Follow the [exceptions](_docs/implementation/services.md).
  Run `pnpm --filter @walletchan/extension exec tsx --test tests/network/externalUrls.test.ts`
  on destination changes. Never exempt a service endpoint to bypass the test.

## Implementation discipline

- Search for shared components, policies, caches and helpers first. Extract
  duplicated logic. Follow the [reuse and naming rules](_docs/AGENT_REFERENCE.md#reuse-over-duplication).
  Use [existing chain, asset and contract helpers](_docs/AGENT_REFERENCE.md#important-patterns).
- Keep one concern per file. Identify an extraction point before adding to a
  300-line file. Keep implementations under roughly 400 lines. Only generated
  data and frozen fixtures routinely exceed this. Keep oversized composition
  root budgets flat or lower. Preserve compatibility facades and effect order.
- Keep `background.ts` bootstrap-only. For new routes use [handler rules](_docs/AGENT_REFERENCE.md#when-adding-new-features),
  one focused router, explicit audience in `messageAccessPolicy.ts`, and
  domain-owned policy. Keep source and mirrored test README maps current.
- Update the app's `.env.example` whenever using a new variable. Use “onchain”
  throughout UI, docs, comments and identifiers.

## Verification and delivery

- Run focused regressions for affected behavior. For UI structure, run
  `pnpm test:extension-ui` and keep architecture, facade and size tests current.
- For extension source, assets, manifest, build config or shared dependencies
  it consumes, run **`pnpm build:extension`** before handoff and unpacked reload.
  Partial builds miss manifest targets. Follow [reload QA](_docs/AGENT_REFERENCE.md#testing-extension-changes).
- **Before every commit touching extension code**, apply the universal checks
  and all relevant sections of [_docs/SECURITY.md](_docs/SECURITY.md) and review
  the affected security domains.
- Website only — use the dev server and inspect copy/style edits in a browser.
  Run relevant tests/typechecks for behavior and `pnpm build:website` for a
  completed feature or release. Stop the dev server before production build
  and restore it afterward because both use `.next`. Skip combined/extension builds.
- Docs only — check links and the diff. No application build is required.
  For changes spanning apps verify each affected consumer.
- Keep local work local when requested. For new work branch from current
  `origin/master` with a short descriptive unprefixed name. Never use the
  `codex/` prefix. Publish via a topic branch and PR to protected `master`,
  including docs and small fixes. Never push or force-push directly to master,
  bypass protections, or run legacy `pnpm release:*` scripts.
- Commit-and-push requests include opening the PR. Merge only with explicit
  authorization. After merge return to master and fast-forward, preserving
  local work. Keep user-designated local files out of commits and PRs.

## Keeping guidance small

- Edit the owning section in place. This file owns routing and mandatory
  checks. [DESIGN.md](DESIGN.md) owns durable visual decisions. The UI skill
  owns review steps and its short references own reusable surface patterns.
  Keep generic design-skill templates, audit logs and changelogs out of these.
- For significant feature, architecture, handler, message, storage or crypto
  changes update the affected `_docs/implementation/` section. For secrets,
  account data, agent permissions, storage keys, message filtering or crypto
  also update `_docs/security/`. Change indexes only when routing changes.
- Keep file ownership in local READMEs, implementation details in code and
  tests, and change history in Git. Replace superseded guidance. Run
  `pnpm check:guidance` after guidance changes. Trim content before adding a
  new rule. If a technical guide outgrows its budget, split by responsibility
  and link both sections from the map. Keep every applicable safety check.
