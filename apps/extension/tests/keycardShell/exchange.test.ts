import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { bytesToHex, hashMessage, hexToBytes, toHex, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { attachShellPort, cancelShell, requestShellSignature } from "../../src/chrome/keycardShell/exchange";
import { decodeShellMap, untag } from "../../src/chrome/keycardShell/protocol";
import { importVaultKey } from "../../src/chrome/crypto";
import { clearInMemoryAuthCache, setCachedVaultKey, setCachedPasswordType } from "../../src/chrome/sessionCache";
import { invalidateAuthCeremonies } from "../../src/chrome/authTransition";
import { fixtures } from "./exports";

const url = "chrome-extension://qa/index.html?route=keycard-sign";
const data = toHex("WalletChan");
const hash = hashMessage({ raw: data });
const signer = privateKeyToAccount(("0x" + "08".repeat(32)) as Hex);
const { type, id, createdAt, deviceId, hdIndex, hdPath } = fixtures[0];
const request = { kind: 3 as const, opId: "sign", data, chainId: 1, account: { type, id, createdAt, deviceId, hdIndex, hdPath, address: signer.address } };

async function wallet(t: TestContext) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "chrome");
  const listeners = new Set<(id: number) => void>();
  Object.defineProperty(globalThis, "chrome", { configurable: true, value: {
    runtime: { getURL: (path: string) => "chrome-extension://qa/" + path },
    tabs: {
      create: async (target: { url: string }) => { assert.equal(target.url, url); return { id: 7 }; },
      onRemoved: {
        addListener: (fn: (id: number) => void) => listeners.add(fn),
        removeListener: (fn: (id: number) => void) => listeners.delete(fn),
      },
    },
  } });
  t.after(async () => {
    await cancelShell(request.opId);
    clearInMemoryAuthCache();
    if (descriptor) Object.defineProperty(globalThis, "chrome", descriptor);
    else Reflect.deleteProperty(globalThis, "chrome");
  });
  setCachedVaultKey(await importVaultKey(new Uint8Array(32).fill(3)));
  setCachedPasswordType("agent");
  return listeners;
}

function attach(id = 7, frameId = 0, target = url) {
  const out: { payload?: Hex; retry?: string; done?: boolean; error?: string }[] = [];
  let disconnected = false;
  let send!: (message: unknown) => Promise<void>;
  let close!: () => void;
  attachShellPort({
    sender: { tab: { id }, frameId, url: target },
    disconnect() { disconnected = true; },
    postMessage: (message: object) => out.push(message),
    onDisconnect: { addListener: (fn: typeof close) => { close = fn; } },
    onMessage: { addListener: (fn: typeof send) => { send = fn; } },
  } as unknown as chrome.runtime.Port);
  return { out, disconnected, send, close };
}

async function response(payload: Hex, key = signer) {
  const id = untag(decodeShellMap(payload).get(1), 37) as Uint8Array;
  const raw = await key.signMessage({ message: { raw: data } });
  return { signature: "0xa201d82550" + bytesToHex(id).slice(2) + "025841" + bytesToHex(hexToBytes(raw)).slice(2) };
}

test("one trusted top-level tab, retry after wrong signer, single release and fresh UUID", async t => {
  const listeners = await wallet(t);
  const pending = requestShellSignature(request, hash);
  await assert.rejects(requestShellSignature(request, hash), /Finish/);
  assert(attach(8).disconnected);
  assert(attach(7, 2).disconnected);
  assert(attach(7, 0, url + "#other").disconnected);
  const page = attach();
  assert(attach().disconnected);
  const payload = page.out[0].payload!;
  await page.send(await response(payload, privateKeyToAccount(("0x" + "09".repeat(32)) as Hex)));
  assert(page.out.at(-1)?.retry);
  const good = await response(payload);
  await Promise.all([page.send(good), page.send(good)]);
  await pending;
  assert.equal(page.out.filter(m => m.done).length, 1);
  assert.equal(listeners.size, 0);
  const next = requestShellSignature(request, hash);
  await Promise.resolve();
  const fresh = attach();
  assert.notEqual(fresh.out[0].payload, payload);
  await fresh.send(good);
  assert(fresh.out.at(-1)?.retry);
  page.close();
  await cancelShell("different");
  fresh.close();
  await assert.rejects(next, /closed/);
});

test("lock, explicit cancellation and tab removal release nothing", async t => {
  const listeners = await wallet(t);
  const pending = requestShellSignature(request, hash);
  await Promise.resolve();
  const page = attach();
  const good = await response(page.out[0].payload!);
  invalidateAuthCeremonies();
  await page.send(good);
  await assert.rejects(pending, /authorization expired/);
  assert(!page.out.some(m => m.done));
  const cancelled = requestShellSignature(request, hash);
  await cancelShell(request.opId);
  await assert.rejects(cancelled, /cancelled/);
  const closed = requestShellSignature(request, hash);
  await Promise.resolve();
  for (const listener of listeners) listener(7);
  await assert.rejects(closed, /closed/);
  assert.equal(listeners.size, 0);
  clearInMemoryAuthCache();
  await assert.rejects(requestShellSignature(request, hash), /Unlock/);
});
