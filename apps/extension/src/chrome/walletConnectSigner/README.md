# WalletConnect signer

This domain uses a connected wallet to sign for a WalletChan account.

- Start with `pairing.ts`, `onboarding.ts`, `setup.ts` and `reconnect.ts` for session ownership.
- Check `policy.ts`, `capabilities.ts`, `payload.ts` and `batchPolicy.ts` for allowed requests.
- Follow `signature.ts`, `transaction.ts`, `batch.ts` and `sequence.ts` for dispatch.
- Review `flights.ts`, `tracking.ts`, `recovery.ts`, `receipt.ts` and `rejection.ts` for pending requests, verification and terminal outcomes.

The dapp-facing session and response queue live in `../walletConnect/`.
