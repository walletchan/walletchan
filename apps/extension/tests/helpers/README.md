# Shared test harnesses

Keep domain assertions beside their tests. Use `chromeStorageHarness.ts` for
deterministic Chrome storage and `deferred.ts` to gate asynchronous work.
Use `chromeSource.ts` for fresh source reads relative to the extension Chrome modules.
