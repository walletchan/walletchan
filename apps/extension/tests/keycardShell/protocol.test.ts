import test from "node:test";
import assert from "node:assert/strict";
import { bytesToHex, hexToBytes, toHex } from "viem";
import { UR, UREncoder } from "@ngraveio/bc-ur";
import { encode } from "cborg";
import { parseShellExport } from "../../src/chrome/keycardShell/derive";
import { decodeKeycardAccount } from "../../src/chrome/keycardShell/identity";
import { buildShellRequest, decodeShellMap, parseShellSignature, untag } from "../../src/chrome/keycardShell/protocol";
import { shellTypedData } from "../../src/chrome/keycardShell/typedData";
import { requestFrames, shellScanner } from "../../src/components/KeycardShell/frames";
import { ACCOUNT_TYPE_CAPABILITIES } from "../../src/chrome/hardware/accountCapabilities";
import { fixtures } from "./exports";

const { uri, ...account } = fixtures[0];
const hex = shellScanner("crypto-hdkey")(uri)!;
const id = "12345678-1234-4321-9876-abcdef012345";
const request = { kind: 3 as const, opId: "qa", data: toHex("WalletChan"), chainId: 1, account };

for (const { uri, ...expected } of fixtures) {
  test("firmware export derives " + expected.hdPath, () => {
    const parsed = parseShellExport(shellScanner("crypto-hdkey")(uri)!);
    assert.equal(parsed.deviceId, expected.deviceId);
    const { address, hdPath, hdIndex } = expected;
    assert.deepEqual(parsed.derive(3), { address, hdPath, hdIndex });
    for (const index of [-1, 1.2, 2**31, Infinity]) assert.throws(() => parsed.derive(index));
    assert.deepEqual(decodeKeycardAccount(expected), expected);
  });
}

test("reject private exports, ambiguous paths and non-Ethereum origins", () => {
  for (const [before, after] of [["02f4", "02f5"], ["182cf5", "182cf4"], ["183cf5", "1800f5"], ["79b00088", "00000000"]]) {
    const changed = hex.replace(before, after);
    assert.notEqual(changed, hex);
    assert.throws(() => parseShellExport(changed));
  }
  for (const patch of [{ hdIndex: 2 }, { deviceId: "00000000" }, { hdPath: "m/44'/60'/0'/1/3" }, { exportHex: hex }]) {
    assert.throws(() => decodeKeycardAccount({ ...account, ...patch }));
  }
  assert.throws(() => decodeShellMap("0xa201000101"));
  assert.throws(() => decodeShellMap("0x" + "00".repeat(513)));
});

test("mixed, corrupt and wrong-type URs never complete a scan", () => {
  assert.throws(() => shellScanner("eth-signature")(uri));
  assert.throws(() => shellScanner("crypto-hdkey")(uri.slice(0, -2) + "AE"));
  const parts = (source: string) => new UREncoder(new UR(Buffer.from(source.slice(2), "hex"), "crypto-hdkey"), 50).encodeWhole();
  const frames = parts(hex);
  const scan = shellScanner("crypto-hdkey");
  assert.equal(scan(frames[1]), undefined);
  assert.equal(scan(frames[1]), undefined);
  assert.throws(() => scan(parts(hex.replace("79b00088", "12345678"))[0]));
  assert.throws(() => scan(frames[0].replace(/1-\d+\//, "1-99/")));
  const fresh = shellScanner("crypto-hdkey");
  assert.equal(frames.reverse().map(fresh).at(-1), hex);
});

test("request keeps reviewed bytes, account, path, fingerprint and RFC 4122 tag", () => {
  const payload = buildShellRequest(request, id);
  const data = decodeShellMap(payload);
  assert.deepEqual(untag(data.get(1), 37), hexToBytes(("0x" + id.replaceAll("-", "")) as `0x${string}`));
  assert.deepEqual(data.get(2), hexToBytes(request.data));
  assert.deepEqual(data.get(6), hexToBytes(account.address));
  const path = untag(data.get(5), 304) as Map<number, unknown>;
  assert.deepEqual(path.get(1), [44, true, 60, true, 0, true, 0, false, 3, false]);
  assert.equal(path.get(2), 0x79b00088);
  assert.equal(requestFrames(payload).length, 1);
  for (const chainId of [0, 2**31, 1.5]) assert.throws(() => buildShellRequest({ ...request, chainId }, id));
  assert.throws(() => buildShellRequest({ ...request, data: toHex("a".repeat(23040)) }, id));
});

function response(v: number, s = "02".repeat(32)) {
  const tail = hexToBytes(toHex(v));
  const sig = Buffer.concat([Buffer.alloc(32, 1), Buffer.from(s, "hex"), tail]);
  return "0xa201d82550" + id.replaceAll("-", "") + "02" + bytesToHex(encode(Uint8Array.from(sig))).slice(2);
}

test("bind signatures to the request and exact chain, including multi-byte legacy v", () => {
  for (const chainId of [1, 8453, 42161, 11155111]) {
    const legacy = { ...request, chainId, kind: 1 as const };
    for (const parity of [0, 1]) {
      const answer = response(35 + 2 * chainId + parity);
      assert.equal(parseShellSignature(answer, id, legacy).v, parity);
      assert.throws(() => parseShellSignature(answer, id, { ...legacy, chainId: chainId + 1 }));
    }
  }
  assert.throws(() => parseShellSignature(response(27), crypto.randomUUID(), request));
  assert.throws(() => parseShellSignature(response(27, "ff".repeat(32)), id, request));
  assert.throws(() => parseShellSignature(response(1), id, request));
  assert.equal(parseShellSignature(response(1), id, { ...request, kind: 4 }).v, 1);
});

test("typed data preserves the reviewed digest and cannot silently switch chains", () => {
  const typed = { types: { Review: [{ name: "value", type: "uint256" }] }, primaryType: "Review",
    domain: { chainId: 1, name: "QA" }, message: { value: 5n } };
  assert.match(shellTypedData(typed).hash, /^0x[a-f0-9]{64}$/);
  assert.throws(() => shellTypedData({ ...typed, domain: { chainId: 1.5 } }));
});

test("Shell never inherits delegation, fee tokens, batches or raw signing", () => {
  const row = ACCOUNT_TYPE_CAPABILITIES.keycardShell;
  assert(row.personalSign && row.typedDataSign && row.directSwap);
  assert(!row.rawEthSign && !row.eip7702 && !row.erc7715 && !row.erc5792Batch && !row.crossDappBatch &&
    !row.feeTokenExecution && !row.sponsoredTransfer && !row.approvalCleanupMutation && !row.privacyPoolsMultiExit);
});
