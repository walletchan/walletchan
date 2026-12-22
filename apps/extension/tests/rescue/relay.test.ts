import test from "node:test";
import assert from "node:assert/strict";
import { keccak256 } from "viem";
import { relayFixture } from "./relayFixture";
import { rescueSubmission } from "../../src/chrome/rescue/relay";
import { configuredRescueRelay, rescueFeeTerms, rescueRelays, defaultRescueRelay } from "../../src/chrome/rescue/capabilities";
import {
  BNB_RESCUE_SIMULATION_RPC,
  BNB_RESCUE_BUILDER,
  FLASHBOTS_SEPOLIA_RESCUE_RELAY,
  FLASHBOTS_RESCUE_RELAY,
} from "../../src/constants/externalUrls";

test("reject unreviewed chain, route and authorization combinations before network access", () => {
  assert.throws(() => rescueSubmission(relayFixture(1), 123n, 56));
  assert.throws(() => rescueSubmission(relayFixture(1, 0), 123n));
  assert.throws(() => rescueSubmission(relayFixture(56), 123n, 56, "flashbots"));
  for (const id of [1, 11155111]) {
    assert.deepEqual(rescueRelays(id), ["flashbots", "public"]);
    assert.equal(configuredRescueRelay(id), "flashbots");
    assert.equal(configuredRescueRelay(id, true), "public");
    assert.throws(() => rescueSubmission(relayFixture(id), 123n, id, "public"));
    assert.throws(() => rescueFeeTerms(id, 100n, undefined, "public"));
    assert.equal(rescueFeeTerms(id, 100n, 15n, "public").tip, 15n);
  }
  assert.throws(() => defaultRescueRelay(99999999));
  assert.deepEqual(rescueRelays(4217), []);
  assert.deepEqual(rescueRelays(8453), ["public"]);
  assert.equal(defaultRescueRelay(42161), "public");
  assert.deepEqual(rescueRelays(56), ["48club", "public"]);
  assert.equal(configuredRescueRelay(56), "48club");
  assert.equal(configuredRescueRelay(56, true), "public");
  assert.throws(() => rescueSubmission(relayFixture(56), 123n, 56, "public"));
  assert.throws(() => rescueFeeTerms(56, 0n, 0n, "public"));
  assert.deepEqual(rescueFeeTerms(56, 0n, 50000000n, "public"), { tip: 50000000n, maxFee: 50000000n });
  assert.throws(() => rescueSubmission(relayFixture(8453), 123n, 8453, "flashbots"));
  assert.throws(() => rescueSubmission(relayFixture(8453), 123n, 8453, "public"));
  assert.throws(() => rescueFeeTerms(8453, 1n));
  assert.throws(() => rescueFeeTerms(8453, 1n, 200000000000n));
  assert.deepEqual(rescueFeeTerms(8453, 1000n, 10n), { tip: 10n, maxFee: 2010n });
  assert.deepEqual(rescueFeeTerms(56, 0n), { tip: 100000000n, maxFee: 100000000n });
  assert.throws(() => rescueFeeTerms(1, 0n));
  assert.throws(() => rescueFeeTerms(1, 80000000000n));
  assert.throws(() => rescueFeeTerms(56, 500000000n));
});

test("By default Ethereum and Sepolia use their respective Flashbots relays with hash-only hints", async (t) => {
  for (const chainId of [1, 11155111]) {
    const raw = relayFixture(chainId);
    const hash = keccak256(raw);
    const relay = rescueSubmission(raw, 100n, chainId);
    const fetch = t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
      assert.equal(url, chainId === 1 ? FLASHBOTS_RESCUE_RELAY : FLASHBOTS_SEPOLIA_RESCUE_RELAY);
      const {
        method,
        params: [p],
      } = JSON.parse(String(init.body));
      if (method === "eth_callBundle")
        return Response.json({
          id: 1,
          result: { stateBlockNumber: 100, results: [{ txHash: hash, gasUsed: 56789 }] },
        });
      assert.equal(method, "eth_sendPrivateTransaction");
      assert.equal(p.maxBlockNumber, "0x68");
      assert.deepEqual(p.preferences, { fast: false, privacy: { hints: ["hash"] } });
      return Response.json({ id: 1, result: hash });
    });
    await assert.rejects(
      relay.simulate(async () => {
        throw Error("locked");
      }),
    );
    assert.equal(fetch.mock.callCount(), 0);
    await relay.simulate(() => {});
    assert.equal(await relay.send(() => {}), true);
    await assert.rejects(relay.send(() => {}));
    assert.equal(fetch.mock.callCount(), 2);
    fetch.mock.restore();
  }
});

test("48 Club checks typed simulation, withholds the outer signature and submits one unmerged private bundle", async (t) => {
  const raw = relayFixture(56);
  const relay = rescueSubmission(raw, 100n, 56);
  const wrong = ["block", "status", "authorization", "from", "input", "gas"];
  const sent: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const { method, params } = JSON.parse(String(init.body));
    assert.equal(init.redirect, "error");
    assert.equal(init.credentials, "omit");
    assert.equal(new Headers(init.headers).has("X-Flashbots-Signature"), false);
    if (method === "eth_simulateV1") {
      assert.equal(url, BNB_RESCUE_SIMULATION_RPC);
      assert.equal(params[1], "0x64");
      assert.equal(params[0].validation, true);
      const [call] = params[0].blockStateCalls[0].calls;
      assert.equal(call.type, "0x4");
      assert.equal(call.chainId, "0x38");
      assert.equal(call.authorizationList[0].chainId, "0x38");
      assert.equal(call.r, undefined);
      assert.equal(call.s, undefined);
      assert.equal(JSON.stringify(init.body).includes(raw), false);
      const failure = wrong.shift();
      const transaction = { ...call, input: call.data, value: "0x0" };
      if (failure === "authorization") delete transaction.authorizationList;
      else if (failure) delete transaction[failure];
      return Response.json({
        id: 1,
        result: [
          {
            number: failure === "block" ? "0x64" : "0x65",
            calls: [{ status: failure === "status" ? "0x0" : "0x1", gasUsed: "0xb3b0" }],
            transactions: [transaction],
          },
        ],
      });
    }
    assert.equal(method, "eth_sendBundle");
    assert.equal(url, BNB_RESCUE_BUILDER);
    assert.deepEqual(params, [{ txs: [raw], maxBlockNumber: 180, noMerge: true }]);
    sent.push(url);
    return Response.json({ id: 1, result: "0x" + "a".repeat(64) });
  });
  for (let i = 0; i < 6; i++) {
    await assert.rejects(relay.simulate(() => {}));
    await assert.rejects(relay.send(() => {}));
  }
  assert.equal(wrong.length, 0);
  await relay.simulate(() => {});
  assert.equal(await relay.send(() => {}), true);
  assert.equal(relay.hash, keccak256(raw));
  assert.deepEqual(sent, [BNB_RESCUE_BUILDER]);
  const revoked = rescueSubmission(raw, 100n, 56);
  await revoked.simulate(() => {});
  await assert.rejects(
    revoked.send(async () => {
      throw Error("locked");
    }),
  );
  await assert.rejects(revoked.send(() => {}));
  assert.equal(sent.length, 1);
});

for (const [name, chainId] of [["Ethereum", 1], ["BNB Chain", 56]] as const) {
  test(`${name} never submits through the read RPC without a current drawer opt-in`, async (t) => {
    const rpc = "https://wallet-rpc.example";
    const network = { chainId, rpcUrl: rpc, rescueUseRpc: false };
    const previous = Object.getOwnPropertyDescriptor(globalThis, "chrome");
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, "chrome", previous);
      else Reflect.deleteProperty(globalThis, "chrome");
    });
    Object.defineProperty(globalThis, "chrome", {
      configurable: true,
      value: { storage: {
        sync: { get: async () => ({ networksInfo: { [name]: network } }) },
        local: { get: async () => ({}) },
      } },
    });
    const disclosed: string[] = [];
    t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
      assert.equal(new URL(String(url)).origin, rpc);
      const { id, method } = JSON.parse(String(init.body));
      if (method !== "eth_chainId") disclosed.push(method);
      return Response.json({ id, jsonrpc: "2.0", result: method === "eth_chainId" ? "0x" + chainId.toString(16) : "0x" });
    });
    const relay = rescueSubmission(relayFixture(chainId), 100n, chainId, "public", rpc);
    await assert.rejects(relay.simulate(() => {}));
    assert.deepEqual(disclosed, []);
    network.rescueUseRpc = true;
    await relay.simulate(() => {});
    network.rescueUseRpc = false;
    await assert.rejects(relay.send(() => {}), /RPC changed/);
    assert.deepEqual(disclosed, ["eth_call"]);
  });
}

test("public simulation and submission recheck the selected RPC, live authorization and one-shot send", async (t) => {
  const rpc = "https://rpc.example/";
  const network = { chainId: 8453, rpcUrl: rpc };
  const previous = Object.getOwnPropertyDescriptor(globalThis, "chrome");
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "chrome", previous);
    else Reflect.deleteProperty(globalThis, "chrome");
  });
  Object.defineProperty(globalThis, "chrome", {
    configurable: true,
    value: {
      storage: {
        sync: { get: async () => ({ networksInfo: { Base: network } }) },
        local: { get: async () => ({}) },
      },
    },
  });
  const raw = relayFixture(8453);
  const make = () => rescueSubmission(raw, 100n, 8453, "public", rpc);
  const disclosures: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const { id, method, params } = JSON.parse(String(init.body));
    if (method === "eth_chainId") return Response.json({ id, jsonrpc: "2.0", result: "0x2105" });
    disclosures.push(method);
    assert.equal(String(url), rpc);
    assert.equal(init.redirect, "error");
    assert.equal(init.credentials, "omit");
    if (method === "eth_call") {
      assert.equal(params[1], "0x64");
      assert.equal(params[0].authorizationList.length, 1);
      assert.equal(params[0].r, undefined);
      assert.equal(params[0].s, undefined);
      assert.equal(params[0].chainId, "0x2105");
      return Response.json({ id, jsonrpc: "2.0", result: "0x" });
    }
    assert.equal(method, "eth_sendRawTransaction");
    assert.deepEqual(params, [raw]);
    return Response.json({ id, jsonrpc: "2.0", result: "0x" + "0".repeat(64) });
  });
  const live = () => {};
  const locked = () => {
    throw Error("locked");
  };
  const first = make();
  await assert.rejects(first.simulate(locked));
  await assert.rejects(first.send(live));
  assert.deepEqual(disclosures, []);
  await first.simulate(live);
  network.rpcUrl = "https://changed.example/";
  await assert.rejects(first.send(live), /RPC changed/);
  await assert.rejects(make().simulate(live));
  network.rpcUrl = rpc;
  const second = make();
  await second.simulate(live);
  await assert.rejects(second.send(locked), /locked/);
  const third = make();
  await third.simulate(live);
  assert.equal(await third.send(live), false);
  await assert.rejects(third.send(live));
  assert.deepEqual(disclosures, ["eth_call", "eth_call", "eth_call", "eth_sendRawTransaction"]);
});
