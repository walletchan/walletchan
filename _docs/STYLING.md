# Extension styling API

Look up the token or primitive you need. [DESIGN.md](../DESIGN.md) owns visual
decisions. [THEME.md](./THEME.md) covers theme engineering and registration.
The [original Bauhaus brief](./archive/bauhaus.md) is historical.

## Token-Driven Architecture

The extension uses a single token contract (`apps/extension/src/theme/tokens.ts`)
implemented by every theme. The factory in `apps/extension/src/theme/createTheme.ts`
translates a `ThemeTokens` object into a Chakra `extendTheme` config. Components
read from intent tokens (`accent.primary`, `surface.raised`, etc.) — they don't
know whether the active theme is Bauhaus, Midnight, or any future addition.

```
ThemeTokens (contract)
  ↓
themes/bauhaus.ts ┐
themes/midnight.ts ┘ → createChakraTheme() → ChakraProvider → React tree
```

## Token Vocabulary

All tokens are **intent-based**, never color-named. A token called `red` would
break the moment a theme decided red wasn't the right CTA color.

### Surface (background layers)
| Token | Purpose |
|---|---|
| `surface.base` | Page background — the deepest layer |
| `surface.raised` | Cards, modals, headers — one step elevated |
| `surface.raisedHover` | Hover state for `raised` (subtle shift) |
| `surface.sunken` | Input fields, recessed containers |
| `surface.overlay` | Modal scrim / backdrop overlay |
| `surface.accentTint` | Subtle accent wash for a distinct surface |

### Foreground (text + icon hierarchy)
| Token | Purpose |
|---|---|
| `fg.primary` | Main body text |
| `fg.secondary` | Labels, metadata, secondary text |
| `fg.muted` | Placeholders, disabled states |
| `fg.inverse` | Text on filled accent backgrounds (button labels, badges) |

### Border
| Token | Purpose |
|---|---|
| `border.subtle` | Hairline dividers |
| `border.default` | Standard borders |
| `border.strong` | Strong dividers, card outlines |
| `border.focus` | Focus ring color |

### Accent (action colors — INTENT-named)
| Token | Purpose |
|---|---|
| `accent.primary` | Ordinary actions and selection (Bauhaus = red, Midnight = blue) |
| `accent.secondary` | Secondary actions, links (Bauhaus = blue, Midnight = light blue) |
| `accent.highlight` | Attention and callouts. For guided steps, saves, review and confirmation use `variant="brand"` (amber in Midnight). The `highlight` button variant is blue in Midnight. |
| `accentFg.primary` / `secondary` / `highlight` | Contrast text colors paired with each accent |

### Status
| Token | Purpose |
|---|---|
| `status.{progress,success,warning,error,info}.bg` | Filled status surface |
| `status.{progress,success,warning,error,info}.fg` | Text or icon on the paired background |
| `status.{progress,success,warning,error,info}.emphasis` | Text or icon on neutral surfaces |
| `status.{progress,success,warning,error,info}.border` | Status border color |
| `status.warning.tint` | Soft tinted warning wash (Bauhaus cornsilk, Midnight recessed) |

### Chart / data viz
| Token | Purpose |
|---|---|
| `chart.positive` | Up / received |
| `chart.negative` | Down / sent values in charts and financial deltas |
| `chart.neutral` | Unchanged |
| `chart.numeric` | Numeric value emphasis in calldata/typed-data displays |
| `chart.series[0..4]` | Multi-line chart series |

### Decorators (theme-specific flourishes)
| Token | Purpose |
|---|---|
| `decorators.cardCorner` | "dot" / "square" / "triangle" / "none" |
| `decorators.dividerStyle` | "solid-thick" / "solid-thin" / "dashed-glow" / "none" |
| `decorators.shapesLogo` | Optional theme-supplied loader component |

## Authoring rules

1. **NEVER use hex literals in components.** Hex belongs only in `theme/themes/*.ts`
   (the theme definitions) and a few exempt locations: `lib/chainIcons.ts`,
   `constants/chainRegistry.ts` (chain brand colors), Chrome API badge calls,
   the WalletChan OS brand banner gradient.
2. **NEVER use legacy color names like `bauhaus.red`, `bauhaus.black`, `bauhaus.yellow`.**
   They're banned in component code as of Phase 13. Use intent tokens.
3. **`text.*` is permitted** as a permanent compat alias for `fg.*`. New code should still prefer `fg.*` — it's the intent name.
4. **Status foreground and emphasis are separate roles.** Use
   `status.<kind>.fg` only for text/icons placed on `status.<kind>.bg`; it is
   WHITE for Bauhaus error because that background is RED. Use
   `status.<kind>.emphasis` for semantic-colored text/icons on neutral surfaces
   (for example destructive rows, error labels, or animated gain/loss hints).
   Do not use `chart.negative` as a generic error color.
5. **For inverted "dark CTA strip" bars** (tx confirmation count badges, chat
   header, Add Token CTA), use the shared `useStripTokens()` hook from `@/theme`.
   Don't duplicate dark-theme ternaries inline.
6. **For toasts**, use `useThemedToast()` from `@/hooks/useThemedToast`. The
   hook maps each status to an accent intent and respects all themes.
7. **`<ModalContent>` and `<MenuList>` should NOT carry inline `bg`/`border`/
   `borderRadius`/`boxShadow` overrides.** The Modal and Menu baseStyles in
   `createTheme.ts` paint them from theme tokens. Same for `<PopoverContent>`
   and `<SliderTrack>` / `<SliderThumb>` as of Phase 13.
8. **For invalid form inputs**, set `isInvalid={...}` and let the Input baseStyle's
   `_invalid` state in `createTheme.ts` paint the border/shadow. Don't pass a
   ternary to `borderColor`.
9. **For Bauhaus-only ornaments** (corner squares, triangles, decorative dots),
   wrap them in `{!isDarkTheme && (...)}` where `isDarkTheme` comes from
   `isDarkThemeId(themeId)` or `tokens.colorMode === "dark"`. Use the helper
   instead of direct ID comparisons so future dark themes get the same restraint.
10. **For SVG `stroke=` and CSS triangle hacks via `borderBottomColor`**, use the
    CSS-var form `var(--chakra-colors-accent-highlight)` instead of token names —
    Chakra style props don't always resolve token paths in those slots.

The Reject All control uses `chart.negative` for visibility on both themes.
Reserve `surface.overlay` for scrims. Use an opaque token for overlay content.
See `tests/ui/themeContrast.test.ts` and `/preview/components` for state checks.

## Theme Exploration Workflow

Use `_docs/EXTENSION_PREVIEW.md` for temporary visual experiments. A theme spike
can add a local theme file and registry entry on an exploration branch, but do
not merge experimental theme IDs into the extension unless the theme is being
promoted as a shipped option.

Before promoting a theme, update the theme registry, `THEME_IDS`, storage docs,
implementation docs, ENS banner flat tokens, CSS pre-paint selectors, and the
preview toolbar. Then run the extension and preview builds. The `/preview/home`
screen should mirror the production homepage placement before judging colors;
fix the preview layout first if it drifts from `App.tsx`.

## Mobile Application Primitives

Application-level layout primitives live in `components/ui/`; they are
separate from `theme/primitives`, which owns token-driven visual surfaces.
Import public app primitives from `@/components/ui` only.

- `AppScreen` is the full-height non-scrolling screen boundary.
- `AppHeader` provides a 56px Back/title/trailing-action header and a focusable
  screen heading.
- `ScreenBody` is the sole scroll owner and retains the standard 16px gutter.
- `ScreenSection` groups by spacing and semantics, not an automatic card.
- `StickyActionBar` owns one primary and at most one secondary bottom action.
- `ListSurface` owns one outer edge; `ListItem` owns row separators and exposes
  media/content/title/description/meta/action slots.
- `FullScreenPicker` is used for searchable or long choices. It is never a
  Modal.
- Use `CompactModal` for short forms with Cancel and Save actions.
- `ActionSheet` is restricted to two through six single-step contextual
  choices.
- `EmptyState` and `SkeletonRow` make empty/loading geometry reusable.

`ScreenStack` uses horizontal hierarchy motion. Forward destinations push
from the right; Back exits to the right; root/auth replacement fades. Covered
layers are inert. Before a forward layer covers the current screen, focus is
released from the outgoing control so the browser never hides a focused
descendant; `inert` supplies both interaction and accessibility-tree exclusion
without redundant `aria-hidden`. The new screen heading receives focus after a
push, while Back restores the prior scroll owner and focus path. Reduced motion
uses a short opacity transition instead of viewport travel.

Review these contracts at `/preview/mobile-primitives` in `journey`, `picker`,
and `sheet` scenarios before migrating a production destination.
