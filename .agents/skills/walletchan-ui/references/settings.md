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
