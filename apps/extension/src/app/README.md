# Extension application composition

This folder contains renderer-wide composition models and runtime boundaries
used by `App.tsx`. Feature components may depend on these dependency-light
models, but they never import the `App.tsx` composition root itself.

- `requestModel.ts` owns the discriminated pending-request union and its stable
  combined ordering. `hooks/adjacentRequest.ts` selects the neighboring prompt
  before a rejection removes the current one from storage.
- `hooks/useSubmittedTransaction.ts` opens the Activity detail route after a
  successful handoff in the sidepanel or fullscreen tab. Pass the action’s
  history ID, including the final swap or bridge leg after approvals. When
  there is no single result, leave the ID unset to show Activity.
  `submittedTransaction.ts` handles delayed writes and cross-dapp attempt IDs.
  Leaving the route cancels the lookup without affecting worker execution.
- `initialSafeRequests.ts` restores only local injected/WalletConnect/ERC-5792
  pending Safe requests automatically; imported and wallet-created proposals
  stay discoverable through the Home inbox. It resolves
  their pinned wallet account without waiting for service sync.
- `hooks/useSafeRequestNavigation.ts` owns Safe review selection, pinned-account
  navigation, and routing through unlock.
- `lazyScreens.ts` owns route-level lazy imports and idle chunk preloading.
- `hooks/useRuntimeMessaging.ts` owns service-worker wake/retry messaging and
  the reconnecting renderer keepalive port.
- `extensionSurface.ts` returns fullscreen tabs to the saved display mode after
  the replacement opens. It opens Portfolio Bundle or Rescue from More in the current
  wallet tab. The compromised account banner also opens Rescue. Popups and side panels launch a full tab
  before dismissing the original surface. While the URL carries `#rescue` or `#portfolio-bundle`,
  leave approval prompts, request pings and startup hints to other wallet
  views. Account updates and wallet locking still apply to both tools.
- `home/HomeAccountReminders` (exported by `HomeBackupReminder.tsx`) composes the
  existing backup reminder and `HomeBunkerRevertWarning`. The latter owns the
  account-ID-only local-storage subscription; App owns rotation navigation.
  `scripts/bunker-revert-warning-qa.ts` checks real reverts, badge lifecycle,
  account scoping, keyboard navigation and narrow Midnight/Bauhaus rendering.
- `home/` and `screens/` contain small App-owned presentation adapters.

Future extractions should follow one effect domain at a time (bootstrap,
runtime messages, viewport, request routing) instead of moving all App state
into one oversized controller hook.
