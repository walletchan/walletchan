# WalletChan design

A person opening WalletChan in a 360px popup should be able to answer three
questions at a glance. What am I doing? What will change? What can I do next?
Keep the common path short. Give experienced users a way to inspect the exact
details before they commit.

Warm Midnight is the default look for fresh extension installs, the website
and public docs. The extension also supports Bauhaus. Preserve existing theme
preferences and fallback behavior. Both themes share a hierarchy and controls.

## Start with a familiar screen

Use the [WalletChan UI skill](.agents/skills/walletchan-ui/SKILL.md). Start
with the current working screen. Its ordinary action should stay just as easy
to find when a new option exists.

- Group controls with what they change. Keep a value beside its label or
  unit. Align repeated values so the eye can compare them without tracing
  arrows or decoding badges.
- Give each fact one home per decision. Remove redundant headings, borders
  and helper copy. Keep necessary instructions direct and risks explicit.
- Keep secondary actions quiet and recognizable with generous hit targets.
  Their placement should make scope clear, especially when an action removes
  a whole item or clears one field. Preserve input and position on return.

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

Use one column with 16px side gutters. Align identity on the left and
comparable amounts on the right. Center a lone label with its mark when
metadata is absent. Give extra width to editable values. Let vertical space
around a centered result shrink before pushing the result below the fold.
Use 4–8px within a text group, 12–16px within a section and 24px between
sections. Match the density of the nearest production view.

A raised surface can separate a result or a list from its surroundings.
Inside it, use spacing and hairlines. Avoid nested cards, repeated badges,
decorative panels and shadows on resting elements. Use 8px control radii,
12px surfaces and 16px floating dialogs. Reserve full rounding for avatars,
marks, statuses and filters. Keep overlay content opaque.

## Trust and financial data

- Start reviews with the outcome. Expose the recipient, relevant network,
  amount, signer, fees and meaningful risks before approval. Use the existing
  pinned signer, fee controls and warning components. Keep raw data and
  optional diagnostics in advanced detail. Never hide required consent there.
- When several assets or networks share one destination, show the destination
  once. Align asset rows, group fees and risks by network, and distinguish
  separate approvals, partial completion and destination settlement. Keep
  single-item review as the visual baseline.
- Preserve token identity and precision. Use tabular values and existing
  amount formatters. Keep the sign, unit and network visible. Let users
  inspect exact values when abbreviated. Pair changes with text or a sign.
- Use saved contact labels before account names or public labels. Every
  displayed `0x` address gets copy and correct-chain explorer access. Use the
  shared `AddressValue` pattern. Middle-truncate compact identifiers and show
  complete checksummed values where users must compare them. Home's chainless
  account identity defaults to Etherscan with other explorers available.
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

- **Blue** marks ordinary interactions, focus, links and selection.
- **Amber** marks the `brand` commitment. Use it for Unlock, saved changes,
  recovery-material commitments and final transaction or batch confirmation.
  Use the `commitment` checkbox variant for durable capabilities, developer
  RPC consent and recovery-account selection. Keep ordinary choices blue.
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
