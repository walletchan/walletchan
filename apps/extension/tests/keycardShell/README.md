# Keycard Shell tests

`exports.ts` holds public account exports from the pinned firmware host driver with synthetic keys. `protocol.test.ts` covers derivation, UR reconstruction, type and size checks, response binding, legacy network IDs, typed data and capability restrictions. `exchange.test.ts` checks the signing tab, retry, cancellation and session boundaries. `import.test.ts` verifies master authorization, duplicate handling and atomic storage.

Run `pnpm exec tsx --test tests/keycardShell/*.test.ts` in the extension directory. The [firmware harness](../../scripts/keycard-shell/README.md) also tests camera import and signing.
