import { relayFixture } from "./relayFixture";
import test from "node:test";
import assert from "node:assert/strict";
import { keccak256, recoverMessageAddress, stringToHex, zeroAddress } from "viem";
import type { Account } from "../../src/chrome/types";
import { assertRescueWindowClosed, defaultPayer, isRescueEoaCode, roles, validateAssets } from "../../src/chrome/rescue/policy";
import { rescueSubmission } from "../../src/chrome/rescue/relay";
import { FLASHBOTS_RESCUE_RELAY } from "../../src/constants/externalUrls";
const source = {
  id: "s",
  type: "seedPhrase",
  seedGroupId: "one",
  derivationIndex: 0,
  compromised: true,
  address: "0x" + "1".repeat(40),
  createdAt: 1,
} as const;
const payer = { id: "p", type: "privateKey", address: "0x" + "2".repeat(40), createdAt: 2 } as const;
const native = { kind: "native", token: zeroAddress, id: "0" } as const;
const recipient = "0x" + "3".repeat(40);
const selection = { sourceId: "s", payerId: "p", recipient, assets: [native], remember: false };
test("removing the compromised flag waits for the last window and rounds up", t => {
  let now = 100_500;
  t.mock.method(Date, "now", () => now);
  const account = { ...source, rescueWindows: {
    1: { payer: payer.address, expires: 102 }, 56: { payer: payer.address, expires: 109 },
  }};
  assert.doesNotThrow(() => assertRescueWindowClosed(source));
  assert.throws(() => assertRescueWindowClosed(account), /Try after 9 seconds/);
  now = 108_999;
  assert.throws(() => assertRescueWindowClosed(account), /Try after 1 second\.$/);
  now++;
  assert.doesNotThrow(() => assertRescueWindowClosed(account));
});

test("rescue accepts empty EOAs and exact EIP-7702 delegation designators", () => {
  const marker = "0xef0100" + "aB".repeat(20);
  for (const code of [undefined, "0x", marker]) assert.equal(isRescueEoaCode(code), true);
  for (const code of ["0x00", "0x6000", "0xef0100", marker.slice(0, -2), marker + "00", marker.replace("aB", "xz")])
    assert.equal(isRescueEoaCode(code), false);
});

test("one default payer per source, with unambiguous legacy choices preserved", () => {
  assert.equal(defaultPayer(undefined), undefined);
  assert.equal(defaultPayer(source), undefined);
  assert.equal(defaultPayer({ ...source, rescuePayerId: payer.id }), payer.id);
  assert.equal(defaultPayer({ ...source, rescuePayers: { 10: "a", 8453: "a" } }), "a");
  const legacy = { ...source, rescuePayers: { 10: "a", 8453: "b" } };
  assert.equal(defaultPayer(legacy), undefined);
  assert.equal(defaultPayer({ ...legacy, rescuePayerId: payer.id }), payer.id);
});

test("a different account from the same seed can pay, receive or do both", () => {
  const sibling = { ...source, id: "p", address: payer.address, derivationIndex: 1, compromised: undefined };
  const destination = { ...sibling, id: "r", address: recipient, derivationIndex: 2 };
  const result = roles([source, sibling, destination], selection);
  assert.equal(result.payer, sibling);
  assert.equal(result.recipient, recipient);
  assert.equal(roles([source, sibling], { ...selection, recipient: sibling.address }).recipient, sibling.address);
  assert.throws(() => roles([source, sibling, { ...destination, compromised: true }], selection));
});

test("rescue requires a distinct unflagged local payer and a valid unflagged destination", () => {
  assert.equal(roles([source, payer], selection).payer.id, "p");
  assert.equal(roles([source, payer], { ...selection, recipient: payer.address }).recipient, payer.address);
  for (const type of ["ledger", "trezor", "bankr", "impersonator", "safe", "safeBunker"]) {
    const other = { ...payer, type } as Account;
    assert.throws(() => roles([source, other], selection));
    assert.throws(() => roles([{ ...source, type } as Account, payer], selection));
  }
  assert.throws(() => roles([source, { ...payer, compromised: true }], selection));
  assert.throws(() => roles([source, { ...payer, address: source.address }], selection));
  assert.throws(() => roles([{ ...source, compromised: undefined }, payer], selection));
  for (const address of [source.address, zeroAddress, "invalid"])
    assert.throws(() => roles([source, payer], { ...selection, recipient: address }));
});
test("asset validation strips extra calldata and rejects duplicates, overflow and unsafe targets", () => {
  assert.deepEqual(validateAssets([{ ...native, ...{ data: "0x1234" } }], []), [native]);
  const nft = { kind: "erc721", token: recipient, id: "0" } as const;
  assert.throws(() => validateAssets([nft], [recipient]));
  for (const assets of [
    [],
    [native, native],
    [nft, { ...nft, id: "01" }],
    [{ ...nft, id: String(2n ** 256n) }],
    [nft, { ...nft, kind: "erc1155" as const }],
    Array.from({ length: 11 }, (_, i) => ({ ...nft, id: String(i) })),
  ])
    assert.throws(() => validateAssets(assets, []));
});
test("signed bytes go only to the fixed relay with hash-only hints and a bounded window", async (t) => {
  const raw = relayFixture(1);
  const hash = keccak256(raw);
  const methods: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, FLASHBOTS_RESCUE_RELAY);
    assert.equal(init.redirect, "error");
    assert.equal(init.credentials, "omit");
    const [address, signature] = new Headers(init.headers).get("X-Flashbots-Signature")!.split(":");
    assert.equal(
      await recoverMessageAddress({
        message: keccak256(stringToHex(String(init.body))),
        signature: signature as `0x${string}`,
      }),
      address,
    );
    const {
      method,
      params: [p],
    } = JSON.parse(String(init.body));
    methods.push(method);
    if (method === "eth_callBundle") {
      assert.deepEqual(p, { txs: [raw], blockNumber: "0x65", stateBlockNumber: "0x64" });
      return Response.json({ id: 1, result: { stateBlockNumber: 100, results: [{ txHash: hash, gasUsed: 56789 }] } });
    }
    assert.deepEqual(p, {
      tx: raw,
      maxBlockNumber: "0x68",
      preferences: { fast: false, privacy: { hints: ["hash"] } },
    });
    return Response.json({ id: 1, result: hash });
  });
  const relay = rescueSubmission(raw, 100n);
  await relay.simulate(() => {});
  assert.equal(await relay.send(() => {}), true);
  assert.deepEqual(methods, ["eth_callBundle", "eth_sendPrivateTransaction"]);
});
test("relay rejects simulation mismatches, errors, reverts and expired authority without fallback", async (t) => {
  let calls = 0;
  const raw = relayFixture(1);
  const relay = rescueSubmission(raw, 1n);
  const row = { txHash: keccak256(raw), gasUsed: 44000 };
  const outcomes = [
    { ...row, error: "failed" },
    { ...row, revert: "0x" },
    { ...row, txHash: "0x1234" },
  ];
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ id: 1, result: { stateBlockNumber: 1, results: [outcomes[calls++]] } }),
  );
  for (let i = 0; i < outcomes.length; i++) await assert.rejects(relay.simulate(() => {}));
  await assert.rejects(
    relay.send(() => {
      throw Error("locked");
    }),
  );
  assert.equal(calls, 3);
});

test("transaction signing rechecks the persisted flag for an already open request", async (t) => {
  const { requireOrdinarySigner } = await import("../../src/chrome/rescue/ordinarySigner");
  const prior = Object.getOwnPropertyDescriptor(globalThis, "chrome");
  t.after(() => {
    if (prior) Object.defineProperty(globalThis, "chrome", prior);
    else Reflect.deleteProperty(globalThis, "chrome");
  });
  const legacy = { ...source, compromised: undefined };
  let accounts: Account[] = [legacy, payer];
  Object.defineProperty(globalThis, "chrome", {
    configurable: true,
    value: { storage: { local: { get: async () => ({ accounts }) } } },
  });
  await requireOrdinarySigner(source.address);
  accounts = [source, payer];
  await assert.rejects(requireOrdinarySigner(source.address), /Transactions require a separate gas payer/);
  await requireOrdinarySigner(payer.address);
  accounts = [legacy, payer];
  await requireOrdinarySigner(source.address);
});
