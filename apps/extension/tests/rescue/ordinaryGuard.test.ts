import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { keccak256 } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { requireOrdinarySigner, requireOrdinaryRetrySigner } from "../../src/chrome/rescue/ordinarySigner";
import { withStorageLock, WALLET_SECRET_OPERATION_LOCK_KEY } from "../../src/chrome/storageLock";
import type { Account } from "../../src/chrome/types";

const signer = privateKeyToAccount(generatePrivateKey());
const recipient = privateKeyToAccount(generatePrivateKey()).address;
const account = { id: "exposed", address: signer.address, type: "privateKey", createdAt: 1 } as const;
let accounts: Account[] = [account];

Object.defineProperty(globalThis, "chrome", {
  configurable: true,
  value: {
    storage: {
      local: {
        set: async (data: { accounts: Account[] }) => { accounts = structuredClone(data.accounts); },
        get: async (key: string) => (key === "accounts" ? { accounts: structuredClone(accounts) } : {}),
      },
    },
    runtime: { async sendMessage() {} },
  },
});

test("Safe and Bunker retries validate the original signed bytes, not the newly selected payer", async () => {
  accounts = [account];
  const raw = await signer.signTransaction({
    type: "eip1559",
    chainId: 1,
    to: recipient,
    nonce: 0,
    gas: 21000n,
    maxFeePerGas: 2n,
    maxPriorityFeePerGas: 1n,
    value: 0n,
  });
  const hash = keccak256(raw);
  await requireOrdinaryRetrySigner(raw, hash, 1, signer.address.toLowerCase());
  await assert.rejects(requireOrdinaryRetrySigner(raw, hash, 1, recipient), /different gas payer/);
  await assert.rejects(requireOrdinaryRetrySigner(raw, keccak256("0x00"), 1), /Could not verify/);
  await assert.rejects(requireOrdinaryRetrySigner("0x1234", keccak256("0x1234"), 1), /Could not verify/);
  accounts = [account, sourceWithWindow(Math.floor(Date.now() / 1000) + 60)];
  await assert.rejects(requireOrdinaryRetrySigner(raw, hash, 1, account.address), /rescue pending/);
  accounts = [{ ...account, compromised: true }];
  await assert.rejects(requireOrdinaryRetrySigner(raw, hash, 1), /Transactions require a separate gas payer/);
  await assert.rejects(requireOrdinaryRetrySigner(raw, hash, 1, account.address), /Transactions require a separate gas payer/);
});

function sourceWithWindow(expires: number): Account {
  return {
    ...account,
    id: "source",
    address: recipient,
    compromised: true,
    rescueWindows: { 1: { payer: signer.address.toLowerCase(), expires } },
  };
}

test("the private payer lock is scoped to a live same-network transaction nonce", async () => {
  const now = Math.floor(Date.now() / 1000);
  accounts = [account, sourceWithWindow(now + 90)];
  await assert.rejects(requireOrdinarySigner(signer.address, 1), /rescue pending/);
  await requireOrdinarySigner(signer.address, 56);
  await requireOrdinarySigner(signer.address);
  await requireOrdinarySigner(privateKeyToAccount(generatePrivateKey()).address, 1);
  accounts = [account, sourceWithWindow(now)];
  await requireOrdinarySigner(signer.address, 1);
});

test("an ordinary send queued during private simulation cannot cross the broadcast boundary", async () => {
  const { prepareSignAndBroadcastTransaction } = await import("../../src/chrome/localSigning/transactionBroadcast");
  accounts = [account];
  let release!: () => void;
  const simulation = new Promise<void>((resolve) => {
    release = resolve;
  });
  const rescue = withStorageLock(WALLET_SECRET_OPERATION_LOCK_KEY, async () => {
    await simulation;
    accounts = [account, sourceWithWindow(Math.floor(Date.now() / 1000) + 90)];
  });
  let broadcast = false;
  const client = {
    prepareTransactionRequest: async () => ({ gas: 21000n }),
    signTransaction: async () => "0x1234",
    request: async () => {
      broadcast = true;
    },
  };
  await requireOrdinarySigner(signer.address, 1);
  const ordinary = prepareSignAndBroadcastTransaction(client as never, { account: signer } as never, {
    chainId: 1,
    supportsSyncSend: false,
    beforeBroadcast: () => requireOrdinarySigner(signer.address, 1),
  });
  release();
  await rescue;
  await assert.rejects(ordinary, /rescue pending/);
  assert.equal(broadcast, false);
});

test("a flag change allows message release but still blocks ordinary transactions", async () => {
  const { revalidatePendingSignatureBeforeRelease } = await import(
    "../../src/chrome/requests/pendingSignatureRelease"
  );
  for (const type of ["privateKey", "seedPhrase"] as const) {
    const local = type === "privateKey" ? account : { ...account, type, seedGroupId: "group", derivationIndex: 0 };
    accounts = [local];
    const pending = {
      id: "signature-race",
      origin: "internal:signature-race",
      trustedInternal: true as const,
      signature: { method: "personal_sign" as const, params: ["0x1234", account.address], chainId: 1 },
      accountId: local.id,
      accountAddress: local.address,
      accountType: type,
    };
    let wrote = false;
    const change = withStorageLock(WALLET_SECRET_OPERATION_LOCK_KEY, async () => {
      accounts = [{ ...local, compromised: true }];
    });
    const release = revalidatePendingSignatureBeforeRelease(pending, type, undefined, async () => {
      wrote = true;
    });
    await change;
    assert.equal((await release).authorized, true);
    assert.equal(wrote, true);
    await assert.rejects(requireOrdinarySigner(local.address, 1), /separate gas payer/);
    accounts = [{ ...local, compromised: true, address: recipient }];
    const replaced = await revalidatePendingSignatureBeforeRelease(pending, type);
    assert.equal(replaced.authorized, false);
  }
});

test("a prepared sponsored transfer cannot be sent after the account is flagged", async (t) => {
  const { submitSponsoredTransfer } = await import("../../src/chrome/sponsoredTransfers/submission");
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw Error("No relayer call expected");
  });
  accounts = [{ ...account, compromised: true }];
  const result = await submitSponsoredTransfer(
    account,
    {
      version: 1,
      id: "prepared",
      txId: "send",
      accountId: account.id,
      accountAddress: account.address,
      accountType: account.type,
      to: recipient,
      amount: "0.000001",
      value: "1",
      createdAt: Date.now(),
      state: "prepared",
      attempts: 0,
      validBefore: Math.floor(Date.now() / 1000) + 600,
      encryptedPayload: { iv: "", salt: "", ciphertext: "" },
    },
    {
      from: account.address,
      to: recipient,
      value: "1",
      validAfter: "0",
      validBefore: "9999999999",
      nonce: "0x" + "aa".repeat(32),
      signature: "0x" + "bb".repeat(65),
    },
  );
  assert.equal(result.success, false);
  assert.equal(fetch.mock.callCount(), 0);
});

test("persisted retries and submissions revalidate the signer under the operation lock", async () => {
  for (const [path, check, effect] of [
    ["safe/execution", "await requireOrdinaryRetrySigner(raw, hash", "return broadcastSerializedTransaction("],
    [
      "safeBunker/deployment",
      "await requireOrdinaryRetrySigner(raw, deploymentHash",
      "await broadcastBunkerBytes(client, raw)",
    ],
    [
      "safeBunker/payer",
      "await requireOrdinarySigner(payer.address, input.chainId)",
      "await client.signTransaction(",
    ],
    [
      "safeBunker/reconciliation",
      "await requireOrdinarySigner(op.outer.payerAddress, state.chainId)",
      "await broadcastBunkerBytes(client, op.outer.raw)",
    ],
    ["sponsoredTransfers/submission", "current.compromised", "request = fetchTextBounded("],
  ]) {
    const source = await readFile(new URL("../../src/chrome/" + path + ".ts", import.meta.url), "utf8");
    const start = source.indexOf(check);
    const lock = source.lastIndexOf("withStorageLock(WALLET_SECRET_OPERATION_LOCK_KEY", start);
    assert.ok(lock >= 0 && start > lock && source.indexOf(effect, start) > start, path);
  }
});

test("ordinary and forced inclusion sends check the chain that consumes the payer nonce", async () => {
  for (const [path, check] of [
    ["localSigning/transactionSigner", "requireOrdinarySigner(account.address, tx.chainId)"],
    ["forceInclusion/rawSigner", "requireOrdinarySigner(account.address, options.chainId)"],
    [
      "forceInclusion/batchLocalBroadcast",
      "requireOrdinarySigner(prepared.viemAccount.address, prepared.l1Chain.id)",
    ],
  ]) {
    const source = await readFile(new URL("../../src/chrome/" + path + ".ts", import.meta.url), "utf8");
    const hook = source.indexOf("beforeBroadcast: async");
    assert.ok(hook >= 0 && source.indexOf(check, hook) > hook, path);
  }
});

test("aborting before dispatch releases only this request and restores the payer preferences", async () => {
  const { reserveSubmission } = await import("../../src/chrome/rescue/accounts");
  const previous = { ...sourceWithWindow(1), rescuePayers: { 1: "old" }, rescueLastRecipient: account.address };
  accounts = [account, structuredClone(previous)];
  const held = { payer: signer.address.toLowerCase(), expires: Math.floor(Date.now() / 1000) + 90, requestId: "first" };
  const undo = reserveSubmission(accounts[1], 1, held, account.id, recipient);
  await assert.rejects(requireOrdinarySigner(signer.address, 1), /rescue pending/);
  const other = { ...held, requestId: "another-network" };
  accounts[1].rescueWindows![56] = other;
  await undo();
  await requireOrdinarySigner(signer.address, 1);
  assert.deepEqual(accounts[1].rescueWindows, { ...previous.rescueWindows, 56: other });
  assert.deepEqual(accounts[1].rescuePayers, previous.rescuePayers);
  assert.equal(accounts[1].rescuePayerId, undefined);
  assert.equal(accounts[1].rescueLastRecipient, previous.rescueLastRecipient);
  const staleUndo = reserveSubmission(accounts[1], 1, held);
  accounts[1].rescueWindows![1] = { ...held, requestId: "replacement" };
  await staleUndo();
  assert.equal(accounts[1].rescueWindows?.[1]?.requestId, "replacement");
  accounts = [account];
});
