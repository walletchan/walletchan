# WalletChan

Run pnpm at the workspace root. The extension lives in `apps/extension`.

## Start at the change

Check the working tree and preserve existing work. Read the guides for each
affected area. Trace entry points, the closest working equivalent, sibling
callers and tests. Follow anomalies from source through storage to display.
Keep audits and explanations read-only unless edits are requested. Respect
scope exclusions across delegates. Separate behavior fixes from refactors.

| Task | Required context |
| --- | --- |
| Cleanup, refactor or audit | [Reuse and deletion checks](_docs/AGENT_REFERENCE.md#reuse-over-duplication), [audit scope](_docs/AGENT_REFERENCE.md#cleanup-and-audits) and [regression tests](_docs/AGENT_REFERENCE.md#regression-tests). |
| Extension UI or review | [UI skill](.agents/skills/walletchan-ui/SKILL.md), [DESIGN.md](DESIGN.md) and matching surface guides. |
| Adding, moving or splitting renderer code | [Component map](apps/extension/src/components/README.md), [UI architecture](_docs/EXTENSION_UI_ARCHITECTURE.md) and [renderer rules](_docs/AGENT_REFERENCE.md#extension-ui-domain-folder-contract). |
| Wallet behavior, messages, background, storage or crypto | Affected [implementation sections](_docs/IMPLEMENTATION.md). For new or moved worker logic also read the [Chrome map](apps/extension/src/chrome/README.md), [security architecture](_docs/SECURITY_ARCHITECTURE.md) and [domain rules](_docs/AGENT_REFERENCE.md#extension-domain-folder-contract). |
| New signer or account type | Follow the [checklist](_docs/implementation/overview.md#account-type-extension-checklist). Run `tests/accounts/accountTypePolicy.test.ts` and the signer matrix below. |
| New or updated chain | [Chain research skill](.agents/skills/walletchan-chain-research/SKILL.md) and [chain registry](_docs/ADD_CHAIN.md). |
| Theme tokens or shared recipes | [Styling API](_docs/STYLING.md) and [theme engineering](_docs/THEME.md). |
| Public docs | [Writing skill](.agents/skills/walletchan-docs/SKILL.md) and [docs app](apps/docs/README.md) before drafting or editing. |
| Website | [Website conventions](_docs/WEBSITE.md#development-conventions), [DESIGN.md](DESIGN.md), equivalent live page and [wagmi/routing rules](_docs/AGENT_REFERENCE.md#website-pages-with-wagmirainbowkit-hooks). |
| Build, development, Firefox or Railway | [Development](_docs/DEVELOPMENT.md), [commands](_docs/AGENT_REFERENCE.md#commands) and the relevant [Firefox](_docs/FIREFOX.md) or [Railway](_docs/RAILWAY.md) guide. |
| Version, migration or release | [Publishing](_docs/PUBLISHING.md). Generate fresh store artifacts via `pnpm zip:cws` after every extension version bump. |
| Session feedback | [Run walletchan-retro](.agents/skills/walletchan-retro/SKILL.md). |

## Extension UI workflow

1. Follow the UI skill even when automatic discovery is unavailable.
   Run `pnpm ui:context --help` to find a family, fixture, topic or journey.
   Start with e.g. `pnpm ui:context portfolio`. Add `--focus` for other surfaces.
2. Map shared callers, tabs, errors, exits and downstream results before edits.
   Prefer the existing component and data path. Keep the same acceptance
   cases through delegation and handoff.
3. Use the same key with `pnpm ui:review`. Inspect the actual changed path
   beside its working equivalent across callers. A fixture can omit steps.
   For new transaction behavior check Activity, Details and cold reopen.
   Report what you exercised and any gaps.

## Independent design pass

For a new multi-screen flow or substantial changes across screens, including
through a shared component, the lead agent must start one fresh subagent
who did none of the implementation. Do this after integration and before
handoff. Skip isolated tweaks and read-only reviews.

Give the reviewer the brief, user decisions, scope limits, changed paths
and captures. Pause overlapping edits.
Have them use [DESIGN.md](DESIGN.md), the relevant app guides and the
[extension review steps](.agents/skills/walletchan-ui/SKILL.md#independent-design-pass)
where applicable. They inspect the assembled flow, fix in-scope design
issues and recapture it. The lead checks the final renders, resolves gaps
and reruns affected checks. If delegation is unavailable or the user
opts out, do the pass locally and disclose that it was a self-review.

## Wallet safety

- Block production WalletChan API traffic in tests, including workers. Fail on unexpected calls. Use fixtures unless live testing is explicitly requested.

- Preserve non-custodial choice. Justify any new block, hidden option or
  consent step with a user requirement, protocol constraint or wallet safety
  invariant. For advisory risks show a contextual warning. Preserve existing
  authorization, validation and required consent.
- For changes touching transactions, signatures or authentication, test **all
  six signing wallet types**. Cover private key, seed phrase, Bankr API,
  Ledger, Trezor and GridPlus. Keep automated coverage for all signers.
  [Test affected devices](_docs/PUBLISHING.md#hardware-wallet-checks) when hardware behavior changes.
  Test Safe proposals and eligible linked owners separately.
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

- Search first. Share common behavior, preserve distinct policies and check
  [consumers before deletion](_docs/AGENT_REFERENCE.md#reuse-over-duplication).
  Use [chain, asset and contract helpers](_docs/AGENT_REFERENCE.md#important-patterns).
- Before adding to a 300-line file, identify a responsibility that can move
  together with its tests. Keep implementations under roughly 400 lines
  except generated data and frozen fixtures. Keep oversized composition
  root budgets flat or lower. Preserve compatibility facades and effect order.
- For a refactor, identify the behavior to preserve before simplifying.
  Check who can trigger it, which state changes, what gets sent and what
  happens on failure. Keep intentional behavior changes separately reviewable.
- Keep `background.ts` bootstrap-only. For new routes use [handler rules](_docs/AGENT_REFERENCE.md#when-adding-new-features),
  one focused router, explicit audience in `messageAccessPolicy.ts`, and
  domain-owned policy. Keep source and mirrored test README maps current.
- Update the app's `.env.example` whenever using a new variable. Use “onchain”
  throughout UI, docs, comments and identifiers.

## Verification and delivery

- In docs and PRs, omit routine device QA status. Report checks performed
  and specific failures or blockers relevant to the change.
- Run [focused regressions](_docs/AGENT_REFERENCE.md#regression-tests).
  Name the failure each test catches and assert an observable effect.
  For UI structure, run `pnpm test:extension-ui` and keep architecture,
  facade and size tests current.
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
  including docs and small fixes. Never push or force-push directly to
  `master` or bypass branch protections.
- For releases, fetch origin and start a clean topic branch at `origin/master`.
  `pnpm release:patch`, `pnpm release:minor` and `pnpm release:major` prepare
  version files and changelog locally without committing, tagging or pushing.
  Follow [Publishing](_docs/PUBLISHING.md) for checks, ZIPs and the PR.
  Verify the merged commit on `master`. With explicit release authorization,
  tag that commit `vX.Y.Z` and push only that tag.
- Commit-and-push requests include opening the PR. Merge only with explicit
  authorization. After merge return to master and fast-forward, preserving
  local work. Keep user-designated local files out of commits and PRs.

## Keeping guidance small

- Edit in place. Keep routing and checks here, visual decisions in [DESIGN.md](DESIGN.md),
  review steps and surface patterns in the UI skill and references.
  Omit generic templates, audit logs and changelogs.
- For significant feature, architecture, handler, message, storage or crypto
  changes update the affected `_docs/implementation/` section. For secrets,
  account data, agent permissions, storage keys, message filtering or crypto
  also update `_docs/security/`. Change indexes only when routing changes.
- Keep ownership in local READMEs, details in code and tests, history in Git.
  Remove stale or repeated advice first. Keep safety rules, edge cases and
  regression examples that change an implementation decision. If a guide
  outgrows its budget, move specialized detail to its owner and link it from
  the task entry point. Keep enough context to recognize when it applies.
  Run `pnpm check:guidance` after guidance edits.
