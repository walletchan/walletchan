# Extension previews and sound

## Extension Preview Harness

The extension includes a Vite preview harness for fast theme iteration without
loading the browser extension:

```bash
pnpm dev:extension-preview
```

Open `http://localhost:4317/preview/all` to compare the key popup screens in
fixed popup/sidepanel frames. Each frame is an isolated iframe document, so
viewport units, Chakra breakpoints, portals, focus, body mode classes, and
scroll ownership use the real target dimensions rather than the outer gallery
viewport.

The harness lives in `apps/extension/src/preview/` and mounts production
controllers/components against deterministic URL-selected fixtures. Home uses
the production `App`; Settings and Portfolio use their production roots;
transaction detail, Swap/Bridge, standalone Swap picker, and confirmation
screens use their production components. A fail-closed Chrome and network
adapter supplies public fixture state, blocks real Bankr/RPC/API calls,
and reports unknown read dependencies instead of silently returning success.
Preview state is reproducible with `theme`, `frame`, `scenario`, and `wallet`
query parameters. See `_docs/EXTENSION_PREVIEW.md` for the workflow and rules
for adding preview screens.

The composed `/preview/mobile-primitives` route exercises the shared mobile
interaction grammar before individual production destinations adopt it. It is
not a synthetic replacement for any product screen.

See `_docs/STYLING.md` for the full token vocabulary and authoring rules.
See `_docs/THEMING_PRD.md` for the engine architecture and phased rollout history.

## Interaction Sounds

The renderer uses `cuelume` plus one WalletChan-owned Web Audio voice for a
deliberately small set of synthesized cues. Feature components never import
the package or custom synthesizer directly. They call
`playInteractionSound()` with a product-level cue from
`src/sounds/soundManager.ts`, which owns the cue-to-recipe mapping and applies
the global preference before playback.

`chrome.storage.local.soundsEnabled` is the canonical preference. Missing or
invalid values default to enabled, so this additive key needs no migration.
The manager listens to `chrome.storage.onChanged`, keeping popup, sidepanel, and
full-page extension views aligned. `useSoundsEnabled()` exposes the same state
to Settings → Appearance → Interaction sounds. Cuelume failures or browser autoplay restrictions remain
silent no-ops; sound never gates authentication or any other wallet behavior.

Current semantic cues:

| Cue | Cuelume recipe | Trigger |
| --- | --- | --- |
| `unlockSuccess` | `sparkle` | Successful password or biometric unlock; preview when interaction sounds are enabled |
| `transactionConfirm` | `sparkle` | User presses Confirm on a single, batch, or split transaction |
| `requestReceived` | `chime` | A dapp connection, transaction, signature, permission, asset-watch, or chain-add request reaches the renderer |
| `actionSheetTransition` | `bloom` | A bottom action sheet or connected-site chain drawer opens or closes |
| `chartValueChange` | Custom value pulse | Portfolio-chart NumberFlow value changes |
| `sliderValueChange` | Short custom tick | Send/Swap slider moves through non-snap values |
| `sliderSnap` | `release` | Send/Swap slider enters a different 0/25/50/75/100 snap stop |
| `portfolioTokenHover` | Custom value click | Fine-pointer entry into a portfolio token row, portfolio section tab, DeFi protocol link, or Activity entry; rate-limited |
| `quickActionHover` | `press` | Fine-pointer entry into Send, Swap, Shield, or More; rate-limited |

The manager owns per-cue cooldowns and fine-pointer eligibility as well as the
recipe mapping. A newly opened renderer plays `requestReceived` when it
bootstraps with pending dapp work; an already-open renderer plays it from the
corresponding `newPending*` runtime message.

`customValueSound.ts` synthesizes the value sounds as a 520Hz sine routed
through a 1500Hz low-pass filter. The chart retains its 5ms attack and 45ms
decay; the slider uses a quieter 3ms attack and 18ms decay so adjacent movement
ticks stay discrete. Both semantic cues can evolve independently. The chart cue
is capped at one pulse per 26ms and plays only when the visible NumberFlow value
changes, not on every raw pointer event.

`useSliderValueSound()` normalizes raw slider input before state updates or
playback. Values within three percentage points of 0/25/50/75/100 collapse to
the same snap value, and repeated events for that normalized value return early
without rewriting the amount or replaying audio. Entering a different snap
stop plays Cuelume `release` once. Actual non-snap value changes play the short
`sliderValueChange` tick, capped at one per 26ms. The hook uses
Chakra's `onChangeStart`/`onChangeEnd` lifecycle rather than inferred pointer
state, so mouse, touch, and keyboard input follow the same rules. Its initial
0% value is seeded as the resting snap point, preventing Chakra's first value
callback from playing `release` before the user has actually moved the slider.

The same synthesizer exposes a portfolio-token value-click variant: the same
520Hz sine and 1500Hz low-pass with a 2ms attack, 12ms decay, and 0.02 peak
gain. It retains the token-hover cue's fine-pointer gating and 140ms cooldown.

New cues should be added to the central mapping only after confirming they fit
the restraint rules in `DESIGN.md`.
