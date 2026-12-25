# WalletConnect signer tests

The signer shares integration fixtures with the [WalletConnect suite](../walletConnect/).
Run `pnpm exec tsx --test tests/walletConnect/*.test.ts` from the extension directory.

- `signer.test.ts` and `signerLifecycle.test.ts` cover signer policy and reconnects.
- `remoteBatch.test.ts` covers remote batch execution.
- `remoteExecution.test.ts` covers submission and receipt recovery.
- `scripts/resolved-transaction-navigation-qa.mjs` exercises review navigation in the browser.
