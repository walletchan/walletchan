import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { createChromeStorageHarness } from "../helpers/chromeStorageHarness";

import {
  PimlicoClient,
  PimlicoRpcError,
} from "../../src/chrome/feePayment/pimlicoClient";
import { operationFixture } from "./userOperationFixture";
import {
  getPackedUserOperationHash,
  submitUserOperationRecoverably,
} from "../../src/chrome/feePayment/submission";

const operation = { ...operationFixture };

function installChromeStorage(t: TestContext) {
  const harness = createChromeStorageHarness();
  t.after(harness.restore);
  return harness.stores.local;
}

function record() {
  return {
    version: 1 as const,
    family: "transaction" as const,
    txId: "tx-1",
    sender: operation.sender,
    chainId: 8453,
  };
}

test("pins a deterministic v0.7 hash before Pimlico submission", async (t) => {
  const values = installChromeStorage(t);
  const expected = getPackedUserOperationHash(operation, 8453);
  let wasPersistedAtSend = false;
  const client = {
    sendUserOperation: async () => {
      wasPersistedAtSend = Array.isArray(values.pendingUserOperations);
      return expected;
    },
  } as PimlicoClient;

  const result = await submitUserOperationRecoverably({
    client,
    record: record(),
    userOperation: operation,
  });
  assert.equal(wasPersistedAtSend, true);
  assert.equal(result.userOperationHash, expected);
  assert.equal(result.outcomeUnknown, false);
});

test("retains the deterministic hash when the submit response is lost", async (t) => {
  const values = installChromeStorage(t);
  const client = {
    sendUserOperation: async () => {
      throw new Error("network disconnected");
    },
  } as PimlicoClient;

  const result = await submitUserOperationRecoverably({
    client,
    record: record(),
    userOperation: operation,
  });
  assert.equal(result.outcomeUnknown, true);
  assert.equal(
    (values.pendingUserOperations as Array<{ userOperationHash: string }>)[0]
      ?.userOperationHash,
    result.userOperationHash,
  );
});

test("removes recovery state after a definite JSON-RPC rejection", async (t) => {
  const values = installChromeStorage(t);
  const client = {
    sendUserOperation: async () => {
      throw new PimlicoRpcError("AA23 reverted", -32500, undefined, true);
    },
  } as PimlicoClient;

  await assert.rejects(
    submitUserOperationRecoverably({
      client,
      record: record(),
      userOperation: operation,
    }),
    /AA23 reverted/,
  );
  assert.deepEqual(values.pendingUserOperations, []);
});

test("removes recovery state when the durable pre-broadcast hook fails", async (t) => {
  const values = installChromeStorage(t);
  let sent = false;
  const client = {
    sendUserOperation: async () => {
      sent = true;
      return getPackedUserOperationHash(operation, 8453);
    },
  } as PimlicoClient;
  await assert.rejects(
    submitUserOperationRecoverably({
      client,
      record: record(),
      userOperation: operation,
      beforeBroadcast: async () => {
        throw new Error("durable preparation failed");
      },
    }),
    /durable preparation failed/,
  );
  assert.equal(sent, false);
  assert.deepEqual(values.pendingUserOperations, []);
});

test("treats a mismatched provider hash as outcome unknown", async (t) => {
  installChromeStorage(t);
  const client = {
    sendUserOperation: async () => `0x${"ff".repeat(32)}`,
  } as PimlicoClient;
  const result = await submitUserOperationRecoverably({
    client,
    record: record(),
    userOperation: operation,
  });
  assert.equal(result.outcomeUnknown, true);
  assert.match(result.warning ?? "", /different UserOperation hash/);
});

test("a final synchronous commit blocks authority revoked while async preparation completes", async (t) => {
  const values = installChromeStorage(t);
  let sent = false;
  let authorized = true;
  const client = { sendUserOperation: async () => { sent = true; return getPackedUserOperationHash(operation, 8453); } } as PimlicoClient;
  await assert.rejects(submitUserOperationRecoverably({
    client, record: record(), userOperation: operation,
    beforeBroadcast: async () => {
      queueMicrotask(() => { authorized = false; });
      return () => { if (!authorized) throw new Error("Authorization changed"); };
    },
  }), /Authorization changed/);
  assert.equal(sent, false);
  assert.deepEqual(values.pendingUserOperations, []);
});

test("final commit executes directly before submission", async (t) => {
  installChromeStorage(t);
  const order: string[] = [];
  const client = { sendUserOperation: async () => { order.push("send"); return getPackedUserOperationHash(operation, 8453); } } as PimlicoClient;
  await submitUserOperationRecoverably({
    client, record: record(), userOperation: operation,
    beforeBroadcast: async () => { order.push("prepare"); return () => { order.push("commit"); }; },
  });
  assert.deepEqual(order, ["prepare", "commit", "send"]);
});

test("a pending private payer can use an EntryPoint nonce but cannot release a 7702 authorization", async (t) => {
  const values = installChromeStorage(t);
  const recordOnMainnet = { ...record(), chainId: 1 };
  values.accounts = [{
    address: operation.paymaster,
    rescueWindows: { 1: { payer: operation.sender, expires: Math.floor(Date.now() / 1000) + 60 } },
  }];
  let sent = 0;
  const client = {
    sendUserOperation: async () => {
      sent++;
      return getPackedUserOperationHash(operation, 1);
    },
  } as PimlicoClient;
  await assert.rejects(submitUserOperationRecoverably({
    client,
    record: recordOnMainnet,
    userOperation: {
      ...operation,
      eip7702Auth: {
        address: operation.paymaster!, chainId: "0x1", nonce: "0x0", r: "0x1", s: "0x1", yParity: "0x0",
      },
    },
  }), /rescue pending/);
  assert.deepEqual(values.pendingUserOperations, []);
  assert.equal(sent, 0);
  await submitUserOperationRecoverably({ client, record: recordOnMainnet, userOperation: operation });
  assert.equal(sent, 1);
});
