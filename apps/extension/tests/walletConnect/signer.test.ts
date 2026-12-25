import assert from "node:assert/strict";
import test from "node:test";
import { approvedAddresses, selectedAddresses } from "../../src/chrome/walletConnectSigner/policy";
import { getAccountTypeCapabilities } from "../../src/chrome/hardware/accountCapabilities";
import { isPrivateAccountMessage } from "../../src/lib/privateAccountMessage";

const a = "0x" + "a".repeat(40);
const b = "0x" + "b".repeat(40);
const grants = {
  eip155: { accounts: ["eip155:1:" + a, "eip155:1:" + a, "eip155:10:" + b], methods: ["personal_sign"] },
  "eip155:10": { accounts: ["eip155:10:" + a, "eip155:1:" + b], methods: ["eth_sendTransaction"] },
  solana: { accounts: ["eip155:1:" + b], methods: ["eth_sendTransaction"] },
};

test("selects grants by namespace, chain, address and method together", () => {
  assert.deepEqual(approvedAddresses(grants), [a, b]);
  assert.deepEqual(approvedAddresses(grants, 1, "personal_sign"), [a]);
  assert.deepEqual(approvedAddresses(grants, 10, "eth_sendTransaction"), [a]);
  assert.deepEqual(approvedAddresses(grants, 1, "eth_sendTransaction"), []);
  assert.deepEqual(approvedAddresses(grants, 10, "personal_sign"), [b]);
  assert.deepEqual(approvedAddresses(grants, 1, "eth_sign"), []);
});

test("save only accepts distinct addresses in the latest live approval", () => {
  assert.deepEqual(selectedAddresses([b, a], [a, b]), [b, a]);
  for (const input of [null, [], [a, a], [b], [a, b], [1]]) {
    assert.throws(() => selectedAddresses(input, [a]));
  }
});

test("pairing is private and remote accounts cannot enter local authority paths", () => {
  assert.ok(isPrivateAccountMessage({ type: "walletConnectAccount" }));
  const capabilities = getAccountTypeCapabilities("walletConnect");
  assert.equal(capabilities.signingTransport, "walletConnect");
  assert.ok(capabilities.personalSign && capabilities.typedDataSign);
  assert.equal(capabilities.eip7702 || capabilities.forceInclusion || capabilities.sponsoredTransfer ||
    capabilities.safeOwner || capabilities.rawEthSign || capabilities.crossDappBatch, false);
  assert.ok(capabilities.erc5792Batch && capabilities.directSwap);
});
