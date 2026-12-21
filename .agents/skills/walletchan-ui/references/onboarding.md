# First use, recovery and unlock

Compare [welcome](../../../../_docs/design/references/welcome.png) and [Onboarding](../../../../apps/extension/src/pages/Onboarding.tsx)
for initial setup. Use [unlock](../../../../_docs/design/references/unlock.png) and [UnlockView](../../../../apps/extension/src/components/UnlockView.tsx)
for returning users. Inspect the actual container before borrowing spacing
from the popup. Preview onboarding uses Midnight and can open full-page.

- Preserve the existing wordmark, mascot placement and breathing room on
  entry. Keep one unmistakable next step and a quiet alternate path.
  Do not carry the illustration into a dense security decision.
- Keep recovery commitments and their specific consequences together.
  Show password requirements when actionable. Preserve visibility controls,
  keyboard submission and recovery or biometric alternatives when supported.
- Keep pending requests visible without allowing them to displace credentials
  or expose protected content. Protect the existing unlock and restore gates.

Use synthetic fixtures. Never capture real phrases, keys, passwords or backup
contents. Exercise validation, submission in progress, rejection, retry and
Back. Test the full-page layout and a short window with the field focused.
