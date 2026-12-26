# Account settings

- `types.ts` defines the settings screen props, subviews and Bankr draft.
- `useRevealSession.ts` reads password mode and agent-password availability
  and focuses the password input for non-agent sessions. Each reveal screen
  owns its secret, verification request and cleanup. The background enforces access.
