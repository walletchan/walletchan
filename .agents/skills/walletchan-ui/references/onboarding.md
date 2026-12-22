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

For dedicated tabs trace each launcher in popup, sidepanel and full wallet.
Reuse an existing full tab and dismiss the launcher after a successful new
tab launch where appropriate. Check the first Back and Home destination,
shared header and footer controls, and the width of nested pickers and forms.
Exercise a concurrent dapp request and unlock. Confirm the intended surface
owns the prompt, and the other tab keeps its draft.

## Dedicated Rescue tab

- In [Overview](../../../../apps/extension/src/components/Rescue/Overview.tsx) center mascot, title and a short prompt. Keep
  the role diagram in the upper part of the remaining space. Pin the
  warning and amber action together at the bottom. Center the warning
  icon vertically against wrapped text.
- Reuse `RescueHeader` and the bounded column through import and Add token.
  Back sits beside the heading. The wordmark and Go Home return to the
  wallet in this tab, as does Back on the intro. Other dapp requests stay
  off this tab.
- In `SourceAccount` preselect the first flagged account if available.
  Otherwise lead with the [account selector](pickers.md), then a quiet “or” and blue
  import link. After selection keep one compact identity and an amber
  notice with an info tooltip. Import remains under + in the picker.
  Keep defaults editable. Back within a draft preserves edits. Returning
  to the intro clears the draft while saved preferences survive.
