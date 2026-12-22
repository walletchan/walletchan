# Shared EOA execution

Signing mechanism adapters below the existing transaction and batch coordinators.

- `signer.ts`: adapts existing local key signing and GridPlus device signing; restores only the selected credential type. GridPlus pins one auth epoch across authorization and outer approvals. No provider route exposes this interface.
- `authorization.ts`: shared atomic-batch delegate recheck and canonical-default-only repair; final existing-delegate check after a device wait.
- `delegation.ts`: explicit Set/Revoke gas bump and chain-bound self-executed authorization preparation.

Callers retain request claims, origin/WalletConnect authorization, master custom-delegate authority, nonce reservation, effect leases, history and result publication. GridPlus owns device/card/path/credential verification and exact signature recovery. Bankr and imported Safe orchestration stay separate.

Tests: `tests/eoaExecution/`, `tests/gridplus/authorization.test.ts`, batch/cross-dapp and delegation regressions.

GridPlus callers return a synchronous source-epoch commit after asynchronous
pre-broadcast preparation. The signer executes it after its final device/credential
check and before beginning the effect, closing revocation during that last await.

Internal typed-data signing also dispatches through this adapter. Native swaps,
staking and cleanup reuse the existing batch coordinators. Token-gas features
retain their own UserOperation/quote lifecycle; ERC-7715 retains master-only
publication and sponsorship retains its intent/relay boundary. No caller gets a
hardware private key or an external raw authorization signature method.
