# Source boundaries and state management

## Architecture

### Source organization contract

Extension background logic is organized by audit domain, not by a flat prefix
convention. `apps/extension/src/chrome/README.md` is the root map. The
`src/chrome/` root is reserved for build entrypoints, documented compatibility
facades, and truly shared primitives; implementations belong in named folders
with a local `README.md` that records responsibilities, dependency direction,
effects, facade, and matching tests.

Implementation files stay below roughly 400 lines. Transitional composition
roots have enforced ratcheting budgets and may not grow while being decomposed.
A facade may preserve imports and exact export identities, but it owns no
authorization, cryptography, persistence, networking, or business policy.
Dependencies flow from entry router → domain coordinator → policy/repository or
pure transformation, never back toward the router.

Tests mirror the source domains under `apps/extension/tests/`; the test root is
kept empty, and every test domain has an audit-map README. Architecture tests
freeze facade identity, forbidden dependency direction, and size ceilings so a
later feature cannot silently collapse the domains back into a large file.

For any behavior-neutral move, storage keys, serialized records, message names,
public exports, and irreversible-effect ordering remain unchanged. A storage or
message-contract change is a separate migration/feature and follows the storage
and security checklists.

### Renderer source organization contract

The React renderer follows the parallel feature-domain contract in
[`EXTENSION_UI_ARCHITECTURE.md`](../EXTENSION_UI_ARCHITECTURE.md) and
`apps/extension/src/components/README.md`. `App.tsx` and page roots compose;
feature implementations live in named component folders with audit maps;
feature-only hooks and pure models stay colocated; `components/ui/` remains
domain-free. Existing flat imports may survive as re-export-only facades while
their implementations move incrementally.

New renderer implementation files stay below roughly 400 lines. Current
oversized screen roots have exact ratcheting budgets in
`tests/ui/moduleSizeBudget.test.ts` and may not grow. UI moves preserve props,
exports, lazy boundaries, request ordering, message/effect ordering,
popup-versus-sidepanel lifecycles, and Bankr/private-key/seed-phrase behavior.
Pure renderer models are covered with Node tests; visual behavior remains in
the production-backed preview and packaged extension QA.

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                                  Dapp                                        │
│                         (e.g., app.aave.com)                                │
│                                                                             │
│  Provider Discovery:                                                        │
│    - EIP-6963: Listen for eip6963:announceProvider events (modern)          │
│    - Legacy: Access window.ethereum directly                                │
└─────────────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼ eth_sendTransaction / RPC calls
┌─────────────────────────────────────────────────────────────────────────────┐
│                         Inpage Script (inpage.js)                           │
│                         ImpersonatorProvider class                          │
│                         - Announces via EIP-6963 events                     │
│                         - Sets window.ethereum (legacy)                     │
│                         - Intercepts wallet methods                         │
│                         - Proxies RPC calls via postMessage                 │
└─────────────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼ postMessage (i_sendTransaction, i_rpcRequest)
┌─────────────────────────────────────────────────────────────────────────────┐
│                        Content Script (inject.js)                           │
│                        - Bridges inpage ↔ background                        │
│                        - Forwards messages via chrome.runtime               │
└─────────────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼ chrome.runtime.sendMessage
┌─────────────────────────────────────────────────────────────────────────────┐
│                     Background Service Worker (background.js)               │
│                     - Message router + Chrome event listeners               │
│                     - Delegates through background composition into         │
│                       focused account/auth/tx/windowing domains             │
│                     - Makes Bankr API calls, proxies RPC calls              │
│                     - Manages encrypted credential cache                    │
└─────────────────────────────────────────────────────────────────────────────┘
                                    │
                    ┌───────────────┴───────────────┐
                    ▼                               ▼
┌──────────────────────────────┐    ┌──────────────────────────────┐
│    Extension Popup           │    │       Bankr API              │
│    (index.html)              │    │  api.bankr.bot               │
│    - Unlock screen           │    │  - POST /wallet/submit       │
│    - Pending tx banner       │    │  - POST /wallet/sign         │
│    - In-popup tx confirm     │    │  - POST /agent/prompt (chat) │
│    - Settings management     │    │  - GET /agent/job/{id} (chat)│
└──────────────────────────────┘    └──────────────────────────────┘
```

Security-critical service-worker code follows the dependency and testing
contract in [`SECURITY_ARCHITECTURE.md`](../SECURITY_ARCHITECTURE.md). In
particular, message transport, authorization, domain orchestration, validated
storage, and cryptography are separate layers. Compatibility facades preserve
existing imports while large modules are decomposed incrementally; they must
not introduce new policy or persistence behavior.

## Security Considerations

1. **API Key Protection**: Encrypted with AES-256-GCM; passwords are never
   stored in plaintext. Native "Never" sessions may store only an encrypted
   password or encrypted passkey-unwrapped general capability with its random
   key split across memory-backed session storage and local storage; fallback
   browsers do not persist either recovery half. Passkey session state never
   stores the PRF output, API key, private keys, seed phrases, or mnemonic key.
2. **Chain Restriction**: Only 4 supported chains, validated at multiple layers
3. **User Confirmation**: Every transaction requires explicit user approval
4. **Origin Display**: Shows requesting dapp's origin in confirmation popup
5. **Cancellation**: Users can cancel long-running transactions

## Error Handling

| Error                       | Handling                         |
| --------------------------- | -------------------------------- |
| Unsupported chain           | Immediate rejection with message |
| API key not configured      | Redirect to settings             |
| Wrong password              | Retry prompt in popup            |
| API error                   | Display error message; chat prompt errors surface the Bankr API `message` field in the assistant error bubble |
| RPC/preparation error before signed bytes are sent | Definite failure; keep/reopen the request and allow retry |
| Local raw-send response lost | Persist the deterministic hash as pending/`broadcastUncertain`, poll it, and do not create a new transaction or higher-nonce tail |
| Bankr submit abort/timeout/408/409/425/429/5xx or unprovable response | Outcome unknown; retain the effect lease and direct the user to check Activity before retrying |

## React State Management

### Transaction Component Keys

The `TransactionConfirmation` component uses `key={selectedTxRequest.id}` to force React to remount when switching between transactions. This ensures:

- All closures capture fresh values
- No stale state when confirming/rejecting
- Correct transaction ID sent to background

### Avoiding Stale State

When handling transaction completion, always capture the current transaction ID before async operations and reload pending requests fresh from storage rather than using React state. This prevents the common bug where async operations use stale closure values.
