import { installRestoreStorage } from "./restoreStorage";
import { restoreChrome } from "../helpers/chromeStorageHarness";
import assert from "node:assert/strict";
import test from "node:test";

test("manual lock cannot be overtaken by an in-flight session restore", async () => {
  const originalChrome = Object.getOwnPropertyDescriptor(globalThis, "chrome");
  const { local, session } = installRestoreStorage({ cloneWrites: false });

  try {
    const sessionModule = await import("../../src/chrome/sessionCache");
    const transitionModule = await import("../../src/chrome/authTransition");

    await sessionModule.storeSessionAtomic(
      "restore-session",
      true,
      "master",
      "correct horse battery staple",
    );
    sessionModule.clearInMemoryAuthCache();

    let releaseUnlock!: () => void;
    let markUnlockStarted!: () => void;
    const unlockGate = new Promise<void>((resolve) => {
      releaseUnlock = resolve;
    });
    const unlockStarted = new Promise<void>((resolve) => {
      markUnlockStarted = resolve;
    });

    const restore = sessionModule.tryRestoreSession(async (password) => {
      assert.equal(password, "correct horse battery staple");
      sessionModule.setCachedPasswordDirect(password);
      sessionModule.setCachedPasswordType("master");
      markUnlockStarted();
      await unlockGate;
      return { success: true, passwordType: "master" as const };
    });

    await unlockStarted;
    let lockFinished = false;
    const lock = transitionModule
      .runSerializedAuthTransition(() => sessionModule.clearAllAuthState())
      .then(() => {
        lockFinished = true;
      });

    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    assert.equal(lockFinished, false);

    releaseUnlock();
    assert.equal(await restore, true);
    await lock;

    assert.equal(sessionModule.getCachedPassword(), null);
    assert.equal(sessionModule.getPasswordType(), null);
    assert.equal(sessionModule.getCurrentSessionId(), null);
    assert.deepEqual(session, {});
    assert.equal(local.sessionEncKey, undefined);
  } finally {
    restoreChrome(originalChrome);
  }
});

test("session restore rejects a persisted master type that decrypts as agent", async () => {
  const originalChrome = Object.getOwnPropertyDescriptor(globalThis, "chrome");
  const { local, session } = installRestoreStorage();

  try {
    const cryptoModule = await import("../../src/chrome/crypto");
    const sessionModule = await import("../../src/chrome/sessionCache");
    sessionModule.updateCachedAutoLockTimeout(0);
    await sessionModule.storeSessionAtomic(
      "mismatched-session",
      true,
      "master",
      "agent-password",
    );
    sessionModule.clearInMemoryAuthCache();
    const key = await cryptoModule.importVaultKey(
      cryptoModule.generateVaultKey(),
    );

    const restored = await sessionModule.tryRestoreSession(async (password) => {
      assert.equal(password, "agent-password");
      sessionModule.setCachedPasswordDirect(password);
      sessionModule.setCachedPasswordType("agent");
      sessionModule.setCachedVaultKey(key);
      sessionModule.setCachedMnemonicKey({
        key,
        keyId: "must-be-cleared",
      });
      return { success: true, passwordType: "agent" as const };
    });

    assert.equal(restored, false);
    assert.equal(sessionModule.getPasswordType(), null);
    assert.equal(sessionModule.getCachedVaultKey(), null);
    assert.equal(sessionModule.getCachedMnemonicKey(), null);
    assert.deepEqual(session, {});
    assert.equal(local.sessionEncKey, undefined);
  } finally {
    restoreChrome(originalChrome);
  }
});

test("the restore primitive rejects and clears a stale Never envelope under a timed setting", async () => {
  const originalChrome = Object.getOwnPropertyDescriptor(globalThis, "chrome");
  const { local, sync, session } = installRestoreStorage();

  try {
    const sessionModule = await import("../../src/chrome/sessionCache");
    sessionModule.updateCachedAutoLockTimeout(0);
    await sessionModule.storeSessionAtomic(
      "stale-never-session",
      true,
      "master",
      "correct horse battery staple",
    );
    sessionModule.clearInMemoryAuthCache();

    // Simulate a sync change that the in-memory timeout cache has not observed
    // yet, then call the primitive directly as the trusted UI route does.
    sync.autoLockTimeout = 300_000;
    sessionModule.updateCachedAutoLockTimeout(0);
    let unlockCalls = 0;
    const restored = await sessionModule.tryRestoreSession(async () => {
      unlockCalls += 1;
      return { success: true, passwordType: "master" as const };
    });

    assert.equal(restored, false);
    assert.equal(unlockCalls, 0);
    assert.deepEqual(session, {});
    assert.equal(local.sessionEncKey, undefined);
  } finally {
    restoreChrome(originalChrome);
  }
});

test("enabling Never auto-lock cannot recreate a session after manual lock", async () => {
  const originalChrome = Object.getOwnPropertyDescriptor(globalThis, "chrome");
  let releaseSyncWrite!: () => void;
  let syncWriteStarted!: () => void;
  const syncWriteGate = new Promise<void>((resolve) => {
    releaseSyncWrite = resolve;
  });
  const syncWriteObserved = new Promise<void>((resolve) => {
    syncWriteStarted = resolve;
  });

  const { local, session } = installRestoreStorage({
    autoLockTimeout: 300_000,
    onDisable() {
      syncWriteStarted();
      return syncWriteGate;
    },
  });

  try {
    const sessionModule = await import("../../src/chrome/sessionCache");
    const transitionModule = await import("../../src/chrome/authTransition");
    sessionModule.updateCachedAutoLockTimeout(300_000);
    sessionModule.setCachedApiKey("credential", "master-password");
    sessionModule.setCachedPasswordType("master");

    const enableNever = transitionModule.runSerializedAuthTransition(() =>
      sessionModule.setAutoLockTimeout(0),
    );
    await syncWriteObserved;

    let lockFinished = false;
    const lock = transitionModule
      .runSerializedAuthTransition(() => sessionModule.clearAllAuthState())
      .then(() => {
        lockFinished = true;
      });
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    assert.equal(lockFinished, false);

    releaseSyncWrite();
    assert.equal(await enableNever, true);
    await lock;

    assert.deepEqual(session, {});
    assert.equal(local.sessionEncKey, undefined);
    assert.equal(sessionModule.getCachedPassword(), null);
    assert.equal(sessionModule.getPasswordType(), null);
  } finally {
    restoreChrome(originalChrome);
  }
});
