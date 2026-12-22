# Preferences and account configuration

Start with [Settings](../../../../_docs/design/references/settings-root.png), [Security](../../../../_docs/design/references/security.png)
or [Appearance](../../../../_docs/design/references/appearance.png). Follow [SettingsScreenFrame](../../../../apps/extension/src/components/Settings/SettingsScreenFrame.tsx),
[SettingsRow](../../../../apps/extension/src/components/Settings/SettingsRow.tsx) and the [registry](../../../../apps/extension/src/components/Settings/settingsRegistry.tsx).

- Add a destination through the existing navigation and search paths. Match
  neighboring row height, leading icon, label, optional explanation and value.
  Use a chevron for navigation. A toggle must describe the resulting state.
- Keep values scannable when names or translated text wrap. Indicate the
  selected choice by shape or check as well as color.
- For staged edits, keep the action area reachable and preserve input after
  validation errors. Place destructive choices away from routine controls.
  Reuse the setting’s existing authentication and confirmation steps.

Test search to destination to Back, keyboard focus, the longest current value,
cancelled changes and a failed save. Reopen the preference after saving to
verify the displayed value agrees with the persisted setting.

## RPC list and drawer

Use [RescueRpcSettings](../../../../apps/extension/src/components/Rescue/RescueRpcSettings.tsx) for both the gear and the fee row.
The gear opens the network list. The fee pill opens that network directly
in the same bottom drawer. Keep the parent review and its edits mounted.

- Left, `ChainIcon` with registered background (check MegaETH), then chain
  name over the effective submission host. Right, route and chevron.
  A private route shows a green lock and provider name. Public RPC uses
  quiet text in the list and an open lock in the clickable fee pill.
- In `NetworkEndpoints` use the real provider mark when available. Omit
  missing icons and their space. Keep provider and hostname legible.
- On networks offering both routes, use Private Mempool and Custom RPC
  tabs. Show the private endpoint. Keep staged choices distinct from the
  active route. A wallet read RPC alone never opts into public submission.

Test cancel, save, a later read change and reopening both screens. Confirm
the review reflects the effective route and refreshes affected fees.
Escape from the endpoint menu, then drawer. Check focus after each close.
