# Account Picker

`AccountPickerScreen.tsx` owns the shared searchable, reorderable account list
used by the public-home account switcher and Settings → Accounts.
In Rescue, the filtered list only selects a source. After selection, the
header’s + imports a private key. Rescue hides the add-account row and
disables reordering. The selection-only picker uses two lines with centered
actions. Named accounts keep the address visible when an ENS name truncates.
The wallet type stays searchable and accessible at narrow widths. The home and Settings pickers also use the two-line layout for compromised
accounts. The badge shares the name or wallet-type line, with reorderable
rows placing actions on the opposite line to keep the address visible.

In `select` mode, choosing a row selects an account. In `manage` mode it
opens account settings and keeps the active account unchanged. The parent
owns navigation, add-account routing and refreshed account state.

The home switcher portals through FullScreenPickerLayer. That layer uses native
inert for the covered app, without aria-hidden on its still-focused trigger.
AccountSwitcher restores trigger focus after the closed picker has unmounted;
Add account and Settings deliberately retain their destination's focus handling.
The shared `AccountPickerRow` omits the secondary identity when it repeats the
main label, so unnamed accounts display their truncated address only once.
The title uses the full identity-column width; row actions share the secondary
details line so they do not shorten the account name's available space.
Unnamed rows center their address/type pair and actions alongside the avatar,
without reserving a secondary-address track.
Names that still truncate expose their full text in a hover tooltip; the
overflow check updates when the row resizes or fonts finish loading.
