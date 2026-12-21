# Theme selection and screen transitions

## Theme Engine

As of v3.2.0 the extension ships a token-driven theme engine. Current themes:
**Bauhaus** (light, geometric, primary colors, hard shadows), **Midnight**
(dark, neutral financial surfaces, blue action focus, quiet elevation). Users select a theme
from Settings → Appearance; the choice persists in
`chrome.storage.local` and does NOT sync across devices.

**Architecture:**

```
apps/extension/src/theme/
├── tokens.ts                # ThemeTokens interface — every theme satisfies this contract
├── createTheme.ts           # Orchestrator: tokens → Chakra extendTheme config
├── recipes/                 # Internal Chakra recipes: actions, fields, selection,
│                            #   content, feedback, and overlays
├── ThemeProvider.tsx        # React context + ChakraProvider wrapper, switches at runtime
├── useThemeSelection.ts     # chrome.storage.local read/write; missing selection falls back to Bauhaus
├── useStripTokens.ts        # Shared dark CTA strip color pair (used in 8+ places)
├── bootstrap.ts             # Pre-React paint sync to avoid theme flash
├── themes/
│   ├── bauhaus.ts           # Light geometric fallback for existing installs with no stored selection
│   └── midnight.ts          # Default dark theme for fresh installs
└── primitives/              # Theme-aware atoms (ThemedCard, ThemedField, IconBox, …)
```

**Pre-paint flow:** `index.tsx` and `onboarding.tsx` call `bootstrapThemeAttribute()`
synchronously before React renders, which reads a localStorage mirror of the
canonical `chrome.storage.local` selection and sets `<html data-theme=...>`.
The CSS in `index.css` / `onboarding.css` uses theme-attribute selectors so
the very first paint matches the user's choice — no flash of the wrong theme.
Fresh installs initialize `selectedThemeId` to Midnight from the service
worker/onboarding path. Existing installs that predate the setting and still
lack `selectedThemeId` fall back to Bauhaus so updates do not auto-change their
appearance.

**Component contract:** Components must consume **intent tokens** —
`accent.primary`, `surface.raised`, `chart.numeric`, etc. — never theme-color
literals or names like `bauhaus.red`. The factory translates tokens to a
Chakra theme per the active `ThemeTokens` shape. To add a new theme, drop a
file in `themes/` satisfying the contract and register it in `ThemeProvider.tsx`.
Zero component edits.

For dark-theme-specific behavior, use `isDarkThemeId(themeId)` or
`tokens.colorMode === "dark"` instead of comparing directly to `"midnight"`.
This keeps future dark variants on the same contrast/ornament rules.

### Mobile screen layer

`apps/extension/src/components/ui/` is the public, domain-free mobile
application layer. It contains the screen/header/body/sticky-action shell,
separator-based list slots, empty/loading states, a full-screen picker, and a
bottom action sheet. These components accept renderable content and callbacks;
they never own wallet, transaction, message, storage, or signing state.

`components/ScreenTransition.tsx` remains the production screen-stack owner.
Hierarchy transitions move horizontally, root/auth replacement fades, covered
layers are inert, and the shared `data-screen-scroll-owner` /
`data-screen-heading` hooks support scroll and focus restoration. See
[Styling](../STYLING.md#mobile-application-primitives) for component anatomy. Before a forward destination covers the current
screen, focus is released from the outgoing descendant; `inert` alone removes
that covered layer from focus and the accessibility tree without a redundant
`aria-hidden` conflict.
