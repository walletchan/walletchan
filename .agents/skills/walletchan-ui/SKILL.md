---
name: walletchan-ui
description: Design, implement or review WalletChan extension UI in React and Chakra, including popups, sidepanels, full tabs and requests. Website and docs have separate guides.
---

# WalletChan extension UI

Read [AGENTS.md](../../../AGENTS.md) and [DESIGN.md](../../../DESIGN.md)
once. `pnpm ui:context <key>` includes both. Use `--focus` for each
additional family the user crosses. Both UI commands accept the same keys.
Use `pnpm ui:context --help` to see which example a topic opens. For example,
`portfolio` opens Home with the Activity guide. Use `history` for transaction
rows or `activity` to compare Home, history and both receipts.

| Task or component | Guide | Example |
| --- | --- | --- |
| Review, signer and fee footer | [Confirmations](references/confirmations.md) | `swap-review` |
| Amounts, recipient pill, forwarding | [Forms](references/forms.md) | `send` |
| Account, payer, token and NFT rows | [Pickers](references/pickers.md) | `sell-token` |
| Positions, history, receipts, status | [Activity](references/activity.md) | `bridge-receipt` |
| Preferences and RPC drawer | [Settings](references/settings.md) | `security` |
| Full-tab entry, import, unlock | [Onboarding](references/onboarding.md) | `welcome` |

## Before editing

Trace labels, handlers, early returns and callers through the result.
Capture live controls with synthetic data. Archives can be stale.
Reuse behavior, formatters and data sources. Move the parent or slot.
Keep marks, menus and targets. Fix layering in the active dialog first.

Map new flows and shared changes in `_temp/`, one row per interaction
including tabs and drawers.

| Entry and task | Live counterpart | Variation and expected recovery | Evidence or gap |
| --- | --- | --- | --- |
| Send and request → payer | DecisionAccountSelector | Saved → change twice → Back. Explicit choice wins | Pending |
| Two networks → review | Existing fee footer | Both fail → one recovers. Keep its gas edit | Pending |
| Submitted batch → reopen | Activity and Details | One record per submitted tx, correct owner and fees | Pending |

Cover the brief and combinations that change available actions or content.
Record deliberate differences. Share and resume this table after handoffs
or compaction. On feedback check siblings and retire superseded screens
from the review path. Respect scope.

For each new step name the decision it adds. If it only reports progress,
check whether the destination can show it on return and reopen.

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
- Revisit the brief and review the assembled flow even when others checked
  individual parts. Follow transactions through [Activity and details](references/activity.md)
  using the same record. Fix, recapture and add a regression for repeatable
  misses. Report paths seen and gaps separately from build and test results.

## Independent design pass

For [large UI changes](../../../AGENTS.md#independent-design-pass), use the
interaction map to find gaps. Compare it with the integrated diff, including
new files and shared callers. Start from the brief and the rendered screens
before reading the implementers’ conclusions.

1. For each changed flow, compare the first viewport with its closest live
   equivalent. Can you tell what changes, what could go wrong and what
   the primary action will do without opening details? Restore missing
   actions and simplify competing headings, repeated labels and nested cards.
2. Replay the **same** crowded or risky state in 360px Midnight and 320px
   Bauhaus. Open the menu or dialog, then cancel and return. Check that
   icons and labels fit their controls and related values line up. Measure
   rendered edges when alignment is ambiguous.
3. Preserve the original captures. After fixes, refresh affected views
   under the same case names and inspect them at actual size, including
   siblings that share the control. Leave changes to wallet behavior and
   consent to the lead. Return the fixes, evidence and remaining gaps.

Keep critiques and drafts local. Follow [reference policy](../../../_docs/design/references/README.md)
for promoted images. Keep durable decisions at their owner.
