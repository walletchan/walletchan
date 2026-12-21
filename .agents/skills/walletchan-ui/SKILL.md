---
name: walletchan-ui
description: Design, implement or review WalletChan extension screens in React and Chakra UI. Use for popup, sidepanel, full-page wallet and request flows, including changes to visual hierarchy or interaction. Website and public docs have separate guides.
---

# WalletChan extension UI

Read the repository [instructions](../../../AGENTS.md) and [design decisions](../../../DESIGN.md)
once. If `pnpm ui:context` printed them, continue from there.

## Choose the screen by what the user is doing

Load one guide at a time. When the task crosses into another surface,
`pnpm ui:context confirmations --focus` switches without repeating shared text.

| User task | Guide | Example ID |
| --- | --- | --- |
| Check an outcome, sign, approve or reject | [Confirmations](references/confirmations.md) | `swap-review` |
| Enter an amount or destination, get a quote | [Forms](references/forms.md) | `send` |
| Find or select tokens, networks or contacts | [Pickers](references/pickers.md) | `sell-token` |
| Understand holdings, history or a receipt | [Activity](references/activity.md) | `bridge-receipt` |
| Configure an account or preference | [Settings](references/settings.md) | `security` |
| Create, import, restore or unlock | [Onboarding](references/onboarding.md) | `welcome` |

## Trace the change before editing

1. Open the live component and capture the closest working flow with synthetic
   data. Read the linked image for the named pattern only. The archive predates
   parts of the current wallet. Keep the current PNG path for comparison.
2. Search by visible label **and** handler. Follow alternate entry points,
   early returns and lazy screens. Which variants should change together?
   Find the shared component or slot. A second copy of the footer, control
   or formatter will drift. Keep only actual behavior differences local.
3. Start from the smallest working case. What does the user need to see,
   change and decide? Add only what the new state requires. For a novel
   layout try two arrangements privately at popup width. Prefer the one
   that makes the common task easiest and the consequence clearest.

## Exercise the interaction

Run from the repository root. Each run prints PNG paths and a local gallery
in `_temp/ui-review/`. Use the narrowest command that covers the change.

```sh
pnpm ui:review send --capture
pnpm ui:review send --capture --before /path/to/before.png
pnpm ui:review forms --matrix
pnpm ui:review batch-swap --candidate /path/to/new-flow.png
```

- `--capture` renders the current 360×600 Midnight fixture offline. Use
  `--matrix` for layout or variant changes. It covers short, standard and
  wide views and both supported themes. Forms also switch single → multiple
  → single. For missing states use a targeted fixture or [preview QA](../../../_docs/EXTENSION_PREVIEW.md).
  The gallery without flags shows only archived examples.
- Follow the affected path with pointer and keyboard. Start fresh, edit,
  change scope or count, go Back and reopen. Verify retained values, focus,
  scroll, enabled actions and the eventual result where applicable. Compare
  the same record across screens before another view warms the cache.
- **Open the PNGs at wallet size.** Compare ordinary and changed states
  with the same data. Can you tell what each number belongs to and what
  each control affects? Remove competing accents, duplicated facts and
  unnecessary framing. Inspect real marks, long and missing labels, pending
  and error states. Check the first viewport, expanded content and last
  row. Extra width should help cramped content. Shorter views should give
  up empty space first.
- Fix visible issues and recapture. A passing assertion cannot judge layout.
  Keep the normal build and safety checks. Report the paths actually seen
  and remaining gaps, including any blocked capture.

## Keep guidance small

Keep alternatives and critique in ignored temporary files. Promote images
only per [reference policy](../../../_docs/design/references/README.md).
Put a repeatable failure in a test. Replace a durable decision at its owner.
Leave one-off preferences and iteration history out of shared guidance.
