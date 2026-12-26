import { installRestoreStorage } from "./restoreStorage";
import { restoreChrome } from "../helpers/chromeStorageHarness";
import assert from "node:assert/strict";
import test from "node:test";

test("session password envelopes are exact-sized and allocation bounded", async () => {
  const originalChrome = Object.getOwnPropertyDescriptor(globalThis, "chrome");
  const { local, session } = installRestoreStorage();

  try {
    const sessionModule = await import("../../src/chrome/sessionCache");
    await sessionModule.storeSessionAtomic(
      "bounded-session",
      true,
      "master",
      "correct horse battery staple",
    );
    assert.equal(
      await sessionModule.getSessionPassword(),
      "correct horse battery staple",
    );

    const validEncrypted = structuredClone(session.encryptedSessionPassword);
    const validKey = local.sessionEncKey;

    local.sessionEncKey = btoa("short");
    assert.equal(await sessionModule.getSessionPassword(), null);

    local.sessionEncKey = validKey;
    session.encryptedSessionPassword = { data: "AAAA", iv: "AAAA" };
    assert.equal(await sessionModule.getSessionPassword(), null);

    session.encryptedSessionPassword = "not-an-envelope";
    assert.equal(await sessionModule.getSessionPassword(), null);

    session.encryptedSessionPassword = {
      data: "A".repeat(Math.ceil((1024 * 1024 + 17) / 3) * 4),
      iv: (validEncrypted as { iv: string }).iv,
    };
    assert.equal(await sessionModule.getSessionPassword(), null);
  } finally {
    restoreChrome(originalChrome);
  }
});
