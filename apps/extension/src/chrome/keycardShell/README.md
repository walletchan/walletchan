# Keycard Shell

The Chromium integration uses local air-gapped Ethereum QR codes.

- `identity.ts` validates public account records on read. `derive.ts` accepts the Ethereum account public key and derives only non-hardened children.
- `import.ts` runs under master authorization and the wallet and accounts locks. It re-derives every selected row before one write and never stores the public export.
- `protocol.ts` owns EIP-4527 CBOR, the path and request UUID, and signature checks. `typedData.ts` checks the typed data representation against the reviewed digest.
- `exchange.ts` binds an in-memory request to one tab, port and session. It recovers the signer before returning to the shared hardware confirmation and broadcast paths in `../ledger/`.

For the native firmware and browser tests see [the host driver](../../../scripts/keycard-shell/README.md).
