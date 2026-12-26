# Shared hardware wallet tests

`offscreenManager.test.ts` proves that concurrent Ledger work creates
one hardware document, does not tear it down while any request is active,
and schedules one idle close after the final request completes. Trezor Connect 10 runs in the background instead. Provider
authorization and operation tests remain in `tests/ledger/` and
`tests/trezor/`.

`transactionPreparation.test.ts` covers stored RPC overrides, custom chain
metadata, missing endpoints and the exact fields copied into signing payloads.
