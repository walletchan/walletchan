# Explorer Transaction Tests

This directory mirrors `src/chrome/explorerTransaction/` and covers the
authorization boundary and navigation/placement invariants for the
extension-owned explorer transaction frame. Pure explorer URL and RPC
transaction parsing remains under `tests/ui/`.

The recorded Monad transaction fixture covers the nested Safe execution /
MultiSend path in `tests/ui/explorerSafeExecutionModel.test.ts`, including
canonical-envelope rejection and preservation of existing Safe risk warnings.

After `pnpm build:extension`, run `node apps/extension/scripts/explorer-transaction-qa.mjs`
from the workspace root for offline Chromium coverage of Etherscan and Blockscout
placement, RPC selection, tab switching, detail remounts, navigation and settings.

Run `node apps/extension/scripts/explorer-labels-qa.mjs` after the build for
offline coverage of Etherscan transfer frames and Blockscout address entities,
including unlinked names, changed hashes and activity count links.
