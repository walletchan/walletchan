import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";

import * as memoryCache from "../../src/chrome/session/inMemoryCache";

test("in-memory cache preserves timeout, cross-clear, and timestamp semantics", () => {
  const originalNow = Date.now;
  let now = 1_000;
  Date.now = () => now;

  try {
    memoryCache.clearInMemoryAuthCache();
    const vaultKey = {} as CryptoKey;
    memoryCache.setCachedApiKey("credential", "master-password");
    memoryCache.setCachedVault([{ id: "account", privateKey: "0x1234" }]);
    memoryCache.setCachedVaultKey(vaultKey);
    memoryCache.setCachedPasswordType("master");
    memoryCache.setCurrentSessionId("session-1");

    now += 999;
    assert.equal(memoryCache.getCachedApiKey(1_000), "credential");
    assert.equal(memoryCache.getPasswordType(1_000), "master");

    now += 2;
    assert.equal(memoryCache.getCachedApiKey(1_000), null);
    assert.equal(
      memoryCache.getCachedVault(1_000),
      null,
      "expiry of one capability clears the whole auth cache",
    );
    assert.equal(memoryCache.getCachedVaultKey(1_000), null);
    assert.equal(memoryCache.getPasswordType(1_000), null);
    assert.equal(memoryCache.getCurrentSessionId(), null);

    memoryCache.setCachedApiKey("never-credential", "never-password");
    now += 10_000_000;
    assert.equal(memoryCache.getCachedApiKey(0), "never-credential");
    assert.equal(memoryCache.getCachedPassword(0), "never-password");

    memoryCache.clearInMemoryAuthCache();
    now = 20_000;
    memoryCache.setCachedApiKey("disconnect-credential", "password");
    memoryCache.setCachedPasswordType("master");
    memoryCache.incrementUIConnections();
    now = 30_000;
    memoryCache.decrementUIConnections();
    now = 30_500;
    assert.equal(memoryCache.getCachedApiKey(1_000), "disconnect-credential");
    assert.equal(memoryCache.getPasswordType(1_000), "master");

    // Direct API-key hydration deliberately keeps the existing credential
    // timestamp rather than extending the session.
    memoryCache.clearInMemoryAuthCache();
    now = 40_000;
    memoryCache.setCachedPasswordDirect("password");
    now = 40_900;
    memoryCache.setCachedApiKeyDirect("direct-credential");
    now = 41_001;
    assert.equal(memoryCache.getCachedApiKey(1_000), null);
  } finally {
    memoryCache.clearInMemoryAuthCache();
    Date.now = originalNow;
  }
});

test("session layers have one-way dependencies and the facade is export-only", async () => {
  const readModule = (name: string) =>
    readFile(new URL(`../../src/chrome/${name}`, import.meta.url), "utf8");
  const [
    state,
    autoLock,
    persistence,
    passkeyPersistence,
    cacheAccess,
    teardown,
    timeoutTransitions,
    restoration,
    legacyRestoration,
    unifiedRestoration,
    facade,
  ] = await Promise.all([
    readModule("session/inMemoryCache.ts"),
    readModule("session/autoLockPolicy.ts"),
    readModule("session/persistence.ts"),
    readModule("session/passkeyPersistence.ts"),
    readModule("session/cacheAccess.ts"),
    readModule("session/teardown.ts"),
    readModule("session/timeoutTransitions.ts"),
    readModule("session/restoration.ts"),
    readModule("session/legacyRestoration.ts"),
    readModule("session/unifiedRestoration.ts"),
    readModule("sessionCache.ts"),
  ]);

  assert.doesNotMatch(state, /chrome\.|from "\.\/(?:persistence|autoLockPolicy)"|from "\.\.\/authTransition"/);
  assert.match(state, /from "\.\.\/types"/);

  assert.doesNotMatch(
    autoLock,
    /from "(?:\.\.\/sessionCache|\.\/inMemoryCache|\.\/persistence|\.\.\/authTransition)"/,
  );
  assert.doesNotMatch(autoLock, /storage\.session|crypto\.subtle/);

  assert.doesNotMatch(
    persistence,
    /from "(?:\.\.\/sessionCache|\.\/inMemoryCache|\.\/autoLockPolicy|\.\.\/(?:authTransition|authHandlers))"/,
  );
  assert.match(persistence, /from "\.\/storage"/);
  assert.match(passkeyPersistence, /from "\.\/persistence"/);
  assert.match(passkeyPersistence, /from "\.\/storage"/);
  assert.doesNotMatch(
    passkeyPersistence,
    /from "(?:\.\.\/sessionCache|\.\/inMemoryCache|\.\/autoLockPolicy|\.\.\/(?:authTransition|authHandlers))"/,
  );

  assert.match(cacheAccess, /from "\.\/autoLockPolicy"/);
  assert.match(cacheAccess, /from "\.\/inMemoryCache"/);
  assert.doesNotMatch(
    cacheAccess,
    /chrome\.|from "\.\/(?:persistence|restoration|teardown|timeoutTransitions)"|from "\.\.\/(?:authTransition|authHandlers)"/,
  );

  assert.match(teardown, /from "\.\/inMemoryCache"/);
  assert.match(teardown, /from "\.\/persistence"/);
  assert.doesNotMatch(
    teardown,
    /from "\.\/(?:autoLockPolicy|cacheAccess|restoration|timeoutTransitions)"|from "\.\.\/(?:authTransition|authHandlers)"/,
  );

  assert.match(timeoutTransitions, /from "\.\.\/authTransition"/);
  assert.match(timeoutTransitions, /from "\.\/autoLockPolicy"/);
  assert.match(timeoutTransitions, /from "\.\/inMemoryCache"/);
  assert.match(timeoutTransitions, /from "\.\/teardown"/);

  assert.match(restoration, /from "\.\.\/authTransition"/);
  assert.match(restoration, /from "\.\/autoLockPolicy"/);
  assert.match(restoration, /from "\.\/cacheAccess"/);
  assert.match(restoration, /from "\.\/legacyRestoration"/);
  assert.match(restoration, /from "\.\/unifiedRestoration"/);
  const restorationLayers = restoration + legacyRestoration + unifiedRestoration;
  assert.match(restorationLayers, /from "\.\/inMemoryCache"/);
  assert.match(restorationLayers, /from "\.\/persistence"/);
  assert.match(restorationLayers, /from "\.\/passkeyPersistence"/);
  assert.match(restorationLayers, /from "\.\/teardown"/);
  assert.doesNotMatch(timeoutTransitions, /authHandlers|sessionCache|restoration/);
  assert.doesNotMatch(restorationLayers, /authHandlers|sessionCache|timeoutTransitions/);

  for (const dependency of [
    "session/autoLockPolicy",
    "session/cacheAccess",
    "session/inMemoryCache",
    "session/passkeyPersistence",
    "session/persistence",
    "session/restoration",
    "session/teardown",
    "session/timeoutTransitions",
  ]) {
    assert.match(facade, new RegExp(`from "\\./${dependency}"`));
  }
  assert.doesNotMatch(
    facade,
    /\b(?:import|function|async function|chrome\.|crypto\.|console\.)\b/,
    "the compatibility facade must contain exports only",
  );

  const chromeDirectory = new URL("../../src/chrome/", import.meta.url);
  const chromeModules = (await readdir(chromeDirectory)).filter((name) =>
    name.endsWith(".ts"),
  );
  for (const name of chromeModules) {
    if (name === "sessionCache.ts") continue;
    const source = await readModule(name);
    assert.doesNotMatch(
      source,
      /from "\.\/session\/(?:inMemoryCache|inMemoryExpiry|autoLockPolicy|cacheAccess|passkeyPersistence|persistence|restoration|legacyRestoration|unifiedRestoration|storage|teardown|timeoutTransitions)"/,
      `${name} must use the stable sessionCache facade`,
    );
  }
});
