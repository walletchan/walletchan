import assert from "node:assert/strict";
import test from "node:test";
import { hashTypedData, parseSignature, parseTransaction, toHex, type TransactionSerializable } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { normalizeGridPlusSignature, verifyGridPlusDigest, verifyGridPlusMessage, verifyGridPlusTransaction } from "../../src/chrome/gridplus/verification";
import { gridPlusPath, gridPlusPathIndices, isGridPlusPath } from "../../src/chrome/gridplus/derivation";
import { decodeGridPlusAccount, decodeGridPlusCredential, decodeGridPlusPairings } from "../../src/chrome/gridplus/codecs";
import { createGridPlusOperationRunner } from "../../src/chrome/gridplus/operation";

const signer = privateKeyToAccount(`0x${"01".repeat(32)}`);
const other = privateKeyToAccount(`0x${"02".repeat(32)}`);
const account = { id: "account-1", type: "gridplus", deviceId: "pairing-1", walletUid: "a1".repeat(32),
  hdPath: "m/44'/60'/0'/0/0", hdIndex: 0, address: signer.address, createdAt: 1 };

test("GridPlus validates released paths including hardened account indices", () => {
  assert.deepEqual(gridPlusPathIndices(gridPlusPath("account", 9)), [0x8000002c, 0x8000003c, 0x80000009, 0, 0]);
  assert.equal(isGridPlusPath("m/44'/60'/0'/0/1", 0), false);
  for (const index of [-1, NaN, 0x80000000, 1.5]) assert.throws(() => gridPlusPath("standard", index));
  assert.throws(() => gridPlusPath("other" as never, 0));
});

test("GridPlus rejects malformed or extended persisted accounts and pairing envelopes", () => {
  assert.equal(decodeGridPlusAccount(account).address, signer.address);
  for (const patch of [{ hdIndex: 2 }, { walletUid: "00".repeat(32) }, { privateKey: "secret" }, { deviceId: "../device" }]) {
    assert.throws(() => decodeGridPlusAccount({ ...account, ...patch }));
  }
  assert.deepEqual(decodeGridPlusPairings(undefined), {});
  assert.throws(() => decodeGridPlusPairings({ version: 2, records: {} }));
  const expected = { pairingId: "pairing-1", deviceId: "SD0001", generation: "generation-1" };
  const credential = { ...expected, version: 1, purpose: "gridplus-pairing", privateKey: "01".repeat(32) };
  assert.deepEqual(decodeGridPlusCredential(credential, expected), credential);
  assert.throws(() => decodeGridPlusCredential(credential, { ...expected, pairingId: "pairing-2" }));
  assert.throws(() => decodeGridPlusCredential({ ...credential, endpoint: "untrusted" }, expected));
});

test("GridPlus verifies personal signatures against exact raw bytes and expected signer", async () => {
  for (const message of ["0x", "0x00ff", toHex("WalletChan ✓")]) {
    const signature = parseSignature(await signer.signMessage({ message: { raw: message as `0x${string}` } }));
    assert.ok(await verifyGridPlusMessage(message as `0x${string}`, signature, signer.address));
    await assert.rejects(verifyGridPlusMessage(message as `0x${string}`, signature, other.address));
    await assert.rejects(verifyGridPlusMessage("0x1234", signature, signer.address));
  }
});

test("GridPlus reconstructs only the reviewed transaction fields", async () => {
  for (const transaction of [
    { type: "legacy", chainId: 1, to: other.address, nonce: 0, gas: 21000n, gasPrice: 1n, value: 1n },
    { type: "eip1559", chainId: 1, to: other.address, nonce: 0, gas: 21000n, maxFeePerGas: 2n, maxPriorityFeePerGas: 1n, value: 1n },
  ] as TransactionSerializable[]) {
    const signed = await signer.signTransaction(transaction);
    const parsed = parseTransaction(signed);
    const sdkSignature = { r: parsed.r, s: parsed.s,
      v: parsed.yParity ?? Number((parsed.v! - 35n - 2n * BigInt(transaction.chainId!)) % 2n) };
    assert.equal(await verifyGridPlusTransaction(transaction, sdkSignature, signer.address), signed);
    await assert.rejects(verifyGridPlusTransaction({ ...transaction, value: 2n }, sdkSignature, signer.address));
    await assert.rejects(verifyGridPlusTransaction(transaction, sdkSignature, other.address));
  }
});

test("GridPlus EIP-712 recovery rejects changed chain, message, or signer", async () => {
  const data = { domain: { name: "WalletChan", chainId: 1 }, types: { Mail: [{ name: "text", type: "string" }] }, primaryType: "Mail" as const, message: { text: "hello" } };
  const signature = parseSignature(await signer.signTypedData(data));
  assert.ok(await verifyGridPlusDigest(hashTypedData(data), signature, signer.address));
  await assert.rejects(verifyGridPlusDigest(hashTypedData({ ...data, domain: { ...data.domain, chainId: 2 } }), signature, signer.address));
  await assert.rejects(verifyGridPlusDigest(hashTypedData({ ...data, message: { text: "changed" } }), signature, signer.address));
  await assert.rejects(verifyGridPlusDigest(hashTypedData(data), signature, other.address));
  for (const sig of [{ r: "0x0", s: "0x1", v: 0 }, { r: "0x1", s: "0x1", v: 35 }, { r: "0x1", s: "0x" + "ff".repeat(32), v: 1 }]) assert.throws(() => normalizeGridPlusSignature(sig));
});

test("GridPlus cancellation rejects promptly while holding the upstream slot", async () => {
  const runner = createGridPlusOperationRunner();
  let settle!: () => void;
  const pending = runner.run("operation-1", async (check) => { await new Promise<void>((resolve) => { settle = resolve; }); check(); return "late"; });
  await Promise.resolve();
  assert.equal(runner.cancel("other-operation"), false);
  assert.equal(runner.cancel("operation-1"), true);
  await assert.rejects(pending, /cancelled/);
  await assert.rejects(runner.run("operation-2", async () => "wrong"), /still in progress/);
  settle(); await new Promise((resolve) => setImmediate(resolve));
  assert.equal(await runner.run("operation-3", async () => "ready"), "ready");
});


test("broadcast claim preserves submission result across cancellation and lock", async () => {
  const runner = createGridPlusOperationRunner();
  let settle!: () => void;
  const pending = runner.run("broadcast", async (check) => {
    check.beginEffect();
    await new Promise<void>((resolve) => { settle = resolve; });
    return "submitted";
  });
  await Promise.resolve();
  assert.equal(runner.cancel("broadcast"), false);
  runner.invalidate();
  await assert.rejects(runner.run("parallel", async () => "wrong"), /still in progress/);
  settle();
  assert.equal(await pending, "submitted");
});

test("GridPlus accepts SDK EIP-155 v only for the exact legacy chain", async () => {
  const parities = new Set<bigint>();
  for (const chainId of [1, 56, 8453, 42161, 31337]) {
    for (const nonce of [0, 1]) {
      const tx = { type: "legacy", chainId, nonce, to: other.address, gas: 21000n, gasPrice: 1n, value: 1n } as const;
      const signed = await signer.signTransaction(tx);
      const { r, s, v } = parseTransaction(signed);
      assert.ok(v !== undefined && v >= 35n);
      parities.add(v - 35n - 2n * BigInt(chainId));
      // SDK bigint and the JSON-transported number must produce identical bytes.
      for (const recovery of [v, Number(v)]) {
        assert.equal(await verifyGridPlusTransaction(tx, { r, s, v: recovery }, signer.address), signed);
      }
      for (const invalid of [v + 2n, v - 2n, v.toString(), Number.MAX_SAFE_INTEGER + 1]) {
        await assert.rejects(verifyGridPlusTransaction(tx, { r, s, v: invalid }, signer.address), /recovery/);
      }
      assert.throws(() => normalizeGridPlusSignature({ r, s, v }), /recovery/);
      await assert.rejects(verifyGridPlusTransaction({ ...tx, value: 2n }, { r, s, v }, signer.address), /different wallet/);
      const typed = { type: "eip1559", chainId, nonce, gas: 21000n, maxFeePerGas: 2n, maxPriorityFeePerGas: 1n } as const;
      await assert.rejects(verifyGridPlusTransaction(typed, { r, s, v }, signer.address), /recovery/);
    }
  }
  assert.deepEqual(parities, new Set([0n, 1n]));
});
