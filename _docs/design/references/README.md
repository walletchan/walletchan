# WalletChan visual references

These images show the pre-multi-token WalletChan implementation at the revision
in [manifest.json](manifest.json). Use each for the named pattern only.
For current layout and behavior, inspect the production component and
[render the current state](../../EXTENSION_PREVIEW.md#compare-with-an-existing-screen).
They do not imply separate design sign-off. For instance, a dapp batch shows
how to group changes, while an internal swap shows which identity belongs at
the top. Preserve the intent of the current task.

Each manifest row contains the ID, preview route, scenario, component relative
to `apps/extension/src/components`, reason to use it, and optional button to
reach the state. Images are 360×600 Midnight previews with the private-key
fixture. The offline runner models the packaged USDC and WCHAN image cache and a mock
firm quote for the existing ETH/USDC estimate. No real wallet is attached.
The portfolio history preview composes production components.

- Browse with `pnpm ui:review`. Pass a family or ID to narrow the gallery.
- Compare with `pnpm ui:review swap-review --capture` or supply a PNG using
  `--candidate`. Add `--before` to compare two captures of the same state.
- The gallery never updates this directory. Keep new work in `_temp/`.
  Promote a reference only after human review of the specific state. Prefer
  replacing a redundant example. Record provenance if revisions differ, update
  its guide and manifest together, and run `pnpm check:guidance`. Keep the
  set small enough to make a clear choice.
