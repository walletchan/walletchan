# WalletChan design

At 360px the user should see what they are doing, what will change and
the next action. Keep exact details inspectable. Warm Midnight is the
default for fresh installs, website and docs. Preserve existing preferences
and fallbacks. The extension’s Bauhaus theme shares the same hierarchy.

## Start with a familiar screen

Follow the [UI skill](.agents/skills/walletchan-ui/SKILL.md). Match the live
wallet’s controls, density and behavior. A new execution path can often use
the same screen. Add a step only for a distinct decision.

- Show the outcome once. Cut headings, cards and copy that repeat it.
  Prefer a label and value to a paragraph. Keep risks beside the affected
  choice, with an actionable next step. Put optional mechanics in details.
- Keep controls beside what they affect. Align values and units. A badge
  belongs beside the identity, without inflating one row. A passive status
  should never require a click to apply the value it describes.
- Keep secondary actions quiet. Make the scope of remove and clear obvious.
  Preserve inputs and position on return.

## Screen composition

Import the existing [application primitives](apps/extension/src/components/ui/index.ts)
from `@/components/ui`. Keep the screen responsible for wiring them together.

| Need | Existing pattern |
| --- | --- |
| Navigate | `AppScreen` fills the viewport. `AppHeader` carries Back, a short title and a contextual action. `ScreenBody` owns scrolling. |
| Group | `ScreenSection` groups by proximity. `ListSurface` owns one edge. `ListItem` aligns rows and draws separators. |
| Decide | `ConfirmationScreen` orders outcome, impact, request context and advanced detail. The result receives the strongest emphasis. |
| Act | `StickyActionBar` keeps a single primary and at most one secondary action reachable. Use its summary and notice slots. |
| Choose | Small contextual choices use a popover. Use `ActionSheet` for 2–6 immediate actions and `FullScreenPicker` for long or searchable choices. |
| Inspect | Use `InlineDisclosure autoScrollOnOpen` for detail below the fold. Expansion reveals the content, collapse keeps the scroll position. Reserve dialogs for blocking decisions. |

Use one column, 16px gutters, identity left and amounts right. Center a
lone label with its mark. Allow 4–8px within a text group, 12–16px within
a section and 24px between sections. Give spare width to editable values.
In full tabs keep nested pages and footers on the same bounded column.
Pin actions at the viewport bottom even with little content. On short
screens shrink decorative space first and let the body scroll.

Prefer proximity and hairlines within a raised surface. Avoid nested cards,
repeated badges and resting shadows. Use 8px control radii, 12px surfaces
and 16px floating dialogs. Reserve full rounding for avatars, marks, statuses
and filters. Keep overlays opaque.

## Trust and financial data

- Lead with the outcome, recipient, network and amount. Pin signer, fees
  and approval. Keep risks and required consent visible before approval.
  Put raw data and diagnostics in advanced detail.
- Show a shared destination once. Group fees and risks by network. Separate
  approvals, partial success and destination settlement. Preserve the
  single-item layout when only one remains.
- Preserve token identity and precision. Use tabular values and existing
  amount formatters. Keep the sign, unit and network visible. Let users
  inspect exact values when abbreviated. Pair changes with text or a sign.
- Use saved contact labels before account names or public labels. Every
  displayed `0x` address gets copy and correct-chain explorer access. Use the
  shared `AddressValue` pattern. Middle-truncate compact identifiers and show
  complete checksummed values where users must compare them. In Home’s explorer list,
  lead with the connected chain or default to Ethereum.
- Use `CopyButton` or its inline Copy → Check feedback for two seconds in
  `accent.highlight`. Never obscure nearby controls with a copy toast.
- Reuse cached token, network, dapp and avatar images. Preserve genuine brand
  colors and registered contrast backgrounds. Keep a stable fallback while
  loading. Verify the actual expected marks load, including in local previews.

## Type, identity and emphasis

Midnight uses Inter with system fallbacks, Bauhaus uses Outfit. Use the
theme mono face for hashes, addresses, calldata and technical values.
Reserve uppercase Anton in `BrandWordmark` for actual logo lockups. Headlines
and controls use sentence case. Use weights 400–700 in Midnight, stable across
interaction states, and tabular numerals for financial and time values.

| Role | Size | Line height |
| --- | ---: | ---: |
| Screen title | 24px | 1.2 |
| Section | 20px | 1.25 |
| Row title | 18px | 1.3 |
| Body and fields | 16px | 1.5 |
| Secondary | 14px | 1.45 |
| Metadata | 12px | 1.4 |

Warm Midnight uses a near-black background, quiet raised graphite surfaces,
light text, subtle dividers and restrained accent color. Follow the existing
[theme contract](apps/extension/src/theme/tokens.ts) and
[recipes](apps/extension/src/theme/recipes/). Use intent tokens in components.
Keep palette literals and theme-specific decisions in the theme implementation.

- **Amber** in Midnight means `variant="brand"` on the main action throughout
  a guided flow, including entry, review, confirmation and completion. Also
  use it for Unlock and saved changes. Both `primary` and `highlight` buttons
  are blue in Midnight. Check the disabled state too.
- Use `commitment` checkboxes for durable permissions, developer RPC consent,
  recovery defaults and forwarding. Keep ordinary selection, focus, links
  and secondary entry points blue in Midnight.
- Use semantic gain, loss, warning and error colors with text or icons. Use
  `status.*.emphasis` on neutral backgrounds and `status.*.fg` on paired
  status backgrounds. Use a strongly red action only for destructive consent.
- Keep [the mascot](_docs/MASCOT.md) for entry, onboarding, empty states and
  reassurance. Protect decision screens from decorative art, large promotional
  headers, ornamental gradients and unrelated motion.

## Behavior under pressure

- Keep visible field labels, 16px input text and 44px field heights. Preserve
  input on errors and offer a specific next step. Support precise keyboard
  entry alongside direct manipulation such as amount sliders.
- Cover hover, pressed, focus-visible, selected, disabled, pending, failed
  and empty states where applicable. Reuse geometry-matched skeletons and
  existing empty states. Keep the action stable when content resolves.
- Keep all controls keyboard accessible and labeled. Make the complete
  checkbox row a target. Prefer 44px actions, at least 40px icon targets and
  a 24px minimum across controls. Keep icons on a 20/24px grid using
  `currentColor`. Meet WCAG 2.2 AA in both themes, including 4.5:1 text
  contrast and 3:1 control boundaries and focus indicators.
- Restore focus and scroll on Back. Keep covered layers inert. Ensure sticky
  actions never obscure the focused field or the last row. Check 320px reflow,
  200% zoom, the 360×600 popup, 480×720 window and narrow or short sidepanels.
- Reuse screen transitions. Push/Back conveys hierarchy, replacement fades.
  Limit movement to transform and opacity and use opacity alone under reduced
  motion. Request only existing semantic sound cues through the shared manager.
  Every outcome remains clear with sound disabled.

Keep this file for durable cross-screen decisions. Put procedures and
surface-specific examples in the UI skill, API details in
[Styling](_docs/STYLING.md), and history in Git. Replace superseded rules
in place. Do not append audits, task notes, screenshots or changelogs here.
