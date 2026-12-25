# Account Picker

`AccountPickerScreen.tsx` owns the shared searchable, reorderable account list
used by the public-home account switcher and Settings → Accounts.
In Rescue, the filtered list only selects a source. After selection, the
header’s + imports a private key. Rescue hides the add-account row and
disables reordering. The selection-only picker uses two lines with centered
actions. Named accounts keep the address visible when an ENS name truncates.
The wallet type stays searchable and accessible at narrow widths.

Home and Settings use two lines for every account. The first shows the name,
selection check and seed group with a one-based account number when applicable.
The Compromised warning takes precedence over the seed label. The second line
shows the address and actions. Unnamed accounts use the wallet label as their
title. Avatar badges identify account types, with the chain badge retained for
Bunker. Hovering the avatar reveals the full wallet label. Search and accessible
names include the original identity and wallet type.

In `select` mode, choosing a row selects an account. In `manage` mode it
opens account settings and keeps the active account unchanged. The parent
owns navigation, add-account routing and refreshed account state.

The home switcher portals through FullScreenPickerLayer. That layer uses native
inert for the covered app, without aria-hidden on its still-focused trigger.
AccountSwitcher restores trigger focus after the closed picker has unmounted;
Add account and Settings deliberately retain their destination's focus handling.
Names that still truncate expose their full text in a hover tooltip; the
overflow check updates when the row resizes or fonts finish loading.
