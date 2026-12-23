# Keycard Shell setup and review

- `Setup.tsx` owns the scanned public export and feeds the shared address picker. Fresh onboarding holds the selection until the password step. The private account channel sends it directly to the worker for re-derivation.
- `Signing.tsx` is the dedicated signing tab. It receives one request from the worker, renders the QR locally and returns the scanned response over its port.
- `Scanner.tsx` opens the camera after a click. It stops tracks on success, error, hide, camera switch or unmount. Frames stay in this document.
- `frames.ts` handles bounded UR framing. The background independently validates the result in `chrome/keycardShell`.
- `brand.ts` uses local monochrome SVGs from WalletChan PR #41. No USB code is used.
