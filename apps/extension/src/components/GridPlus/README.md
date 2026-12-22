# GridPlus setup and reconnect

The Chromium Add account route uses `GridPlusSetupScreen.tsx` for the case-sensitive six-character device ID, optional Advanced → Relay URL and 6–8 character alphanumeric pairing code, followed by the shared hardware address picker. `gridPlusFlowAdapter.ts` contains trusted UI message calls; no SDK state or pairing credential reaches React. Brand/derivation configuration and the shared logo/avatar/status wrappers retain existing theme tokens. The packaged SVG is the official monochrome GRID+ logo from the
[GridPlus brand kit](https://github.com/GridPlus/brand-assets/blob/main/Logo%20Kit/SVG/grid-plus-logo-black.svg),
used unchanged for both the compact identifier and wordmark. Its upstream viewBox
ratio is preserved; the shared mask applies the active foreground theme color.
Brand guidance: [official GridPlus assets](https://docs.gridplus.io/resources/gridplus-brand-assets).

Initial onboarding uses the same component with a public selection callback and the shared onboarding canvas supplied by `pages/onboarding/GridPlusOnboardingStep.tsx`. The password step consumes only its public ticket; background finalization owns credentials, import and rollback.

GridPlus uses the standard confirmation screen before hardware signing.

`GridPlusReconnect.tsx` owns the disconnected, pairing-code and verified states
inside transaction, batch and signature confirmations. Dismissing the prompt
keeps Reconnect available. Success returns to review for explicit approval.
