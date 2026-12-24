import assert from "node:assert/strict";
import test from "node:test";
import { atomicSupport, remoteCalls, remoteId, remoteMode, remoteStatus } from "../../src/chrome/walletConnectSigner/batchPolicy";
import type { WalletSendCallsParams } from "../../src/chrome/erc5792Types";
import { remoteTransaction } from "../../src/chrome/walletConnectSigner/payload";

const address = "0x1111111111111111111111111111111111111111";
const params: WalletSendCallsParams = {
  version: "2.0.0", chainId: "0x1", id: "local", atomicRequired: true,
  calls: [{ to: address, value: "0x001" }, { to: address, data: "0x1234" }],
};

test("atomic approval is never silently downgraded and ready needs a separate upgrade", () => {
  const supported = { atomic: { status: "supported" } };
  assert.equal(atomicSupport({ "0x0": supported }, 1), true);
  assert.equal(atomicSupport({ "0x0": supported, "0x1": { atomic: { status: "ready" } } }, 1), false);
  assert.equal(atomicSupport({ "0x2": supported }, 1), false);
  assert.throws(() => remoteMode(params, false, true));
  assert.throws(() => remoteMode(params, true, false));
  assert.equal(remoteMode(params, true, true), "atomic");
  const optional = { ...params, atomicRequired: false };
  assert.equal(remoteMode(optional, true, false), "native");
  assert.equal(remoteMode(optional, false, false), "sequential");
  assert.throws(() => remoteMode({ ...optional, capabilities: { extra: {} } }, false, false));
  assert.throws(() => remoteMode({ ...optional, calls: [{ to: address, capabilities: { extra: { optional: false } } }] }, true, false));
});

test("project only reviewed fields to the phone and validate remote bundle identifiers", () => {
  const payload = remoteCalls(params, address, 1, true);
  assert.ok(!("id" in payload));
  assert.equal(payload.from, address);
  assert.equal(payload.calls[0].value, "0x1");
  assert.equal(payload.calls[1].data, "0x1234");
  assert.equal(remoteId({ id: "phone" }), "phone");
  assert.throws(() => remoteId({ id: "" }));
  const hash = "0x" + "1".repeat(64);
  const result = { chainId: "0x1", id: "phone", status: 200, atomic: true, receipts: [{ transactionHash: hash }] };
  assert.deepEqual(remoteStatus(result, "phone", 1, true, 2).hashes, [hash]);
  for (const change of [{ id: "other" }, { atomic: false }, { chainId: "0xa" }, { receipts: [] }, { status: 999 }]) {
    assert.throws(() => remoteStatus({ ...result, ...change }, "phone", 1, true, 2));
  }
});

test("swap leg preserves fee overrides and never forwards an unreviewed nonce", () => {
  const tx = { from: address, to: address, chainId: 1, value: "17", gasPrice: "15" };
  const { request } = remoteTransaction(tx, address, { gasLimit: "21000", maxFeePerGas: "22", maxPriorityFeePerGas: "3" });
  assert.deepEqual(request, { from: address, to: address, chainId: "0x1", value: "0x11", gas: "0x5208", maxFeePerGas: "0x16", maxPriorityFeePerGas: "0x3" });
  assert.throws(() => remoteTransaction({ ...tx, nonce: 0 }, address));
  assert.throws(() => remoteTransaction(tx, "0x" + "2".repeat(40)));
});
