---
name: walletchan-ui
description: Design, implement or review WalletChan extension UI in React and Chakra, including popups, sidepanels, full tabs and requests. Website and docs have separate guides.
---

# WalletChan extension UI

Read [AGENTS.md](../../../AGENTS.md) and [DESIGN.md](../../../DESIGN.md)
once. `pnpm ui:context <family>` includes both. Use `--focus` for each
additional family the user crosses.

| Task or component | Guide | Example |
| --- | --- | --- |
| Review, signer and fee footer | [Confirmations](references/confirmations.md) | `swap-review` |
| Amounts, recipient pill, forwarding | [Forms](references/forms.md) | `send` |
| Account, payer, token and NFT rows | [Pickers](references/pickers.md) | `sell-token` |
| Positions, history, receipts, status | [Activity](references/activity.md) | `bridge-receipt` |
| Preferences and RPC drawer | [Settings](references/settings.md) | `security` |
| Full-tab entry, import, unlock | [Onboarding](references/onboarding.md) | `welcome` |

## Before editing

Trace each entry through the final result.
Search labels, handlers, early returns and shared callers. Capture the live
component with synthetic data. Archives illustrate one pattern. Reuse
production behavior, formatters and data sources. For placement changes move its parent or slot.
Preserve its marks, menu and hit targets. Repair layering inside the active
dialog before considering a substitute control.

For a new flow or shared change, keep a short working table in `_temp/`.
Use one row per distinct interaction, including secondary tabs and drawers.

| Entry and task | Live counterpart | Variation and expected recovery | Evidence or gap |
| --- | --- | --- | --- |
| Send and request → payer | DecisionAccountSelector | Saved → change twice → Back. Explicit choice wins | Pending |
| Two networks → review | Existing fee footer | Both fail → one recovers. Keep its gas edit | Pending |
| Submitted batch → reopen | Activity and Details | One record per submitted tx, correct owner and fees | Pending |

Adapt the rows to the brief. Account for every promised behavior. Exercise
combinations that change what the user can see or do. Record deliberate
differences. Share the rows across contributors and resume from them after
compaction. On feedback, check sibling callers for the same issue.
Respect the requested scope.

## Verify the changed path

- Use `pnpm ui:review send --capture` before editing and add `--before <png>`
  afterwards. Use `pnpm ui:review forms --matrix` or `pnpm ui:review rescue --matrix`
  for those interactions. Other IDs may show only one fixture at several
  sizes. No flags shows the archive. For a missing path, add a focused
  [scenario](../../../_docs/EXTENSION_PREVIEW.md#compare-with-an-existing-screen)
  or run the built extension offline. Keep captures synthetic and local.
- Exercise pointer and keyboard. Start cold, change scope, undo, go Back
  and reopen. Try a late response, failed refresh and retry. Check enabled
  actions, retained edits, focus and scroll. Open nested menus and Escape
  one layer at a time. Check console warnings and the active focus target.
- **Inspect the PNGs at actual size** beside the ordinary path with the same
  data. Try two layouts privately for novel work. Check short and tall
  views, both themes, real and missing marks, long names and IDs. Look at
  the first viewport, expanded content and last row. Compare spacing and
  alignment with adjacent rows. Remove repeated facts and unnecessary steps.
- Revisit the original brief from a fresh start. Follow transactions through
  [Activity and details](references/activity.md) using the same record.
  Review the assembled flow even when other agents checked individual parts.
  Fix, recapture and add a regression for repeatable misses. Report paths
  actually seen and unverified gaps separately from build and test results.

Keep critiques and drafts local. Follow [reference policy](../../../_docs/design/references/README.md)
for promoted images. Keep durable decisions at their owner.
