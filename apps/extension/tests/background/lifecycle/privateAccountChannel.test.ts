import assert from "node:assert/strict";
import test from "node:test";
import { privateAccountChannel } from "../../../src/chrome/background/lifecycle/privateAccountChannel";
import { ACCOUNT_CHANNEL, sendAccountMessage, sendPrivateAccountMessage } from "../../../src/lib/privateAccountMessage";

const root = "chrome-extension://wallet/";
const sender = { url: root + "onboarding.html", frameId: 0, documentId: "original" };
const message = { type: "gridPlusCompleteOnboarding", password: "fixture" };

function install(t: import("node:test").TestContext, key: string, value: unknown) {
  const original = Object.getOwnPropertyDescriptor(globalThis, key);
  Object.defineProperty(globalThis, key, { configurable: true, value });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, key, original);
    else Reflect.deleteProperty(globalThis, key);
  });
}

test("private delivery uses the browser sender once and preserves asynchronous responses", async t => {
  install(t, "chrome", { runtime: { getURL: () => root } });
  const calls: unknown[] = [];
  const channel = privateAccountChannel((body, from, reply) => {
    calls.push([body, from]);
    queueMicrotask(() => { reply({ success: true }); reply({ success: false }); });
    return true;
  });
  function begin(from = sender) {
    let ticket: string | undefined;
    channel.runtime({ type: ACCOUNT_CHANNEL }, from, response => { ticket = response.ticket; });
    return ticket;
  }
  async function deliver(ticket: unknown, changes = {}, body = message) {
    const replies: unknown[] = [];
    let lifetime: Promise<void> | undefined;
    channel.receive({
      isTrusted: true, source: { url: sender.url, frameType: "top-level" },
      ports: [{ postMessage: (response: unknown) => replies.push(response), close() {} }],
      data: { type: ACCOUNT_CHANNEL, ticket, message: body, sender: { documentId: "fake" } },
      waitUntil: (work: Promise<void>) => { lifetime = work; }, ...changes,
    } as any);
    await lifetime;
    return replies;
  }
  assert.equal(begin({ ...sender, frameId: 1 }), undefined);
  for (const url of ["https://example.org/onboarding.html", root + "open.html", "chrome-extension://other/index.html"]) {
    assert.equal(begin({ ...sender, url }), undefined);
  }
  const ticket = begin();
  assert.deepEqual(await deliver(ticket), [{ success: true }]);
  assert.deepEqual(await deliver(ticket), [null]);
  assert.deepEqual(await deliver(begin(), { isTrusted: false }), [null]);
  assert.deepEqual(await deliver(begin(), { source: { url: sender.url, frameType: "nested" } }), [null]);
  assert.deepEqual(await deliver(begin(), { source: { url: root + "index.html", frameType: "top-level" } }), [null]);
  assert.deepEqual(await deliver(begin(), {}, { ...message, type: "resetExtension" }), [null]);
  const expired = begin();
  const later = Date.now() + 11_000;
  t.mock.method(Date, "now", () => later);
  assert.deepEqual(await deliver(expired), [null]);
  assert.deepEqual(calls, [[message, sender]]);
});

test("unavailable or interrupted transport never resends credentials on runtime messaging", async t => {
  const broadcasts: unknown[] = [];
  let active: unknown;
  install(t, "location", new URL(sender.url));
  install(t, "navigator", { serviceWorker: { getRegistration: async () => ({ active }) } });
  install(t, "chrome", { runtime: {
    getURL: (path: string) => root + path,
    sendMessage: async (request: unknown) => { broadcasts.push(request); return { ticket: "fixture" }; },
  } });
  for (const type of ["initializeOnboardingCredential", "gridPlusCompleteOnboarding", "gridPlusPair", "gridPlusReconnect",
    "addPrivateKeyAccount", "addSeedPhraseGroup", "previewSeedAddresses", "saveSeedPhraseOnly", "addBankrAccount"]) {
    await assert.rejects(sendAccountMessage({ type, password: "fixture" }), /securely/);
  }
  active = { scriptURL: root + "wrong.js", postMessage: () => assert.fail() };
  await assert.rejects(sendAccountMessage(message), /securely/);
  active = { scriptURL: root + "static/js/background.js", postMessage() { throw new Error("closed"); } };
  await assert.rejects(sendAccountMessage(message), /securely/);
  await assert.rejects(sendPrivateAccountMessage({ type: "resetExtension" }), /securely/);
  assert.equal(broadcasts.length, 11);
  for (const item of broadcasts) assert.deepEqual(item, { type: ACCOUNT_CHANNEL });
});

test("Firefox directs credential requests to its own event page and returns the worker result", async t => {
  const origin = "moz-extension://wallet";
  install(t, "location", { protocol: "moz-extension:", origin });
  install(t, "window", {});
  const channel = privateAccountChannel((body, from, reply) => {
    assert.deepEqual(body, message);
    assert.equal(from.url, origin + "/onboarding.html");
    reply({ success: false, error: "Master session required" });
    return false;
  });
  const page = { postMessage(data: unknown, target: string, ports: MessagePort[]) {
    assert.equal(target, origin);
    channel.receive({ data, origin, ports, isTrusted: true, source: null } as any);
  } };
  install(t, "chrome", { runtime: {
    getURL: () => origin + "/",
    getBackgroundPage: (callback: (page: unknown) => void) => callback(page),
    sendMessage: (body: unknown) => new Promise(resolve =>
      channel.runtime(body, { url: origin + "/onboarding.html", frameId: 0 }, resolve)),
  } });
  assert.deepEqual(await sendAccountMessage(message), { success: false, error: "Master session required" });
});
