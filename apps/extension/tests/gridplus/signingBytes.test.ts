import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { keccak256, hashMessage, hashTypedData, parseSignature, serializeTransaction, toHex, zeroAddress, type Hex } from "viem";
import { offscreenHarness, signTyped } from "./offscreenHarness";
import { privateKeyToAccount } from "viem/accounts";
import { validateEIP712TypedData } from "../../src/chrome/eip712Validator";
import { verifyGridPlusDigest, verifyGridPlusMessage, verifyGridPlusTransaction } from "../../src/chrome/gridplus/verification";
import { buildSafeTransactionTypedData, computeSafeTransactionHash } from "../../src/chrome/safe/transactionHash";

const sdkPath = createRequire(import.meta.url).resolve("gridplus-sdk");
const { decodeFirstSync } = createRequire(sdkPath)("cbor");
const { signatureExport } = createRequire(sdkPath)("secp256k1");
const signer = privateKeyToAccount(`0x${"01".repeat(32)}`);
const values = ["0x", "0x00", "0x01", "0x0000", "0x000100"] as const;

function safeInput(data: Hex) {
  return { chainId: 1, safeAddress: signer.address, safeVersion: "1.4.1",
    transaction: { to: signer.address, value: "0", data, operation: 0, safeTxGas: "0", baseGas: "0",
      gasPrice: "0", gasToken: zeroAddress, refundReceiver: zeroAddress, nonce: 0 } } as const;
}

for (const format of ["cjs", "mjs"]) {
  test(`GridPlus ${format} preserves signed message bytes`, async t => {
    // Expose the private frame builder in a temporary copy. No changes to the
    // installed package, no mocked encoding and no device or network access.
    const dir = await mkdtemp(join(tmpdir(), "gridplus-typed-"));
    t.after(() => rm(dir, { recursive: true, force: true }));
    await symlink(dirname(dirname(dirname(sdkPath))), join(dir, "node_modules"), "junction");
    const file = join(dir, `sdk.${format}`);
    const source = await readFile(join(dirname(sdkPath), `index.${format}`), "utf8");
    const expose = "{ buildEthereumMsgRequest, buildTransaction, parseGenericSigningResponse, getFwVersionConst }";
    await writeFile(file, source + "\n" + (format === "mjs" ? "export " : "module.exports = ") + expose + ";\n");
    const sdk = format === "mjs" ? await import(pathToFileURL(file).href) : createRequire(import.meta.url)(file);
    const build = (payload: object | string, protocol = "eip712") => sdk.buildEthereumMsgRequest({
      payload, protocol, signerPath: [0x8000002c, 0x8000003c, 0x80000000, 0, 0],
      fwConstants: sdk.getFwVersionConst(Buffer.from([9, 18, 0])),
    });
    // Protocol byte, 24-byte derivation path, then little-endian CBOR length.
    const wire = (frame: Buffer) => decodeFirstSync(frame.subarray(27, 27 + frame.readUInt16LE(25))).message;

    for (const kind of ["plain", "SafeTx"]) {
      await t.test(kind, async () => {
        for (const data of values) {
          const typed = kind === "SafeTx" ? buildSafeTransactionTypedData(safeInput(data)) : {
            domain: {}, primaryType: "Example", types: { EIP712Domain: [], Example: [{ name: "data", type: "bytes" }] },
            message: { data },
          };
          const expected = kind === "SafeTx" ? computeSafeTransactionHash(safeInput(data)) : hashTypedData(typed as never);
          const request = build(typed);
          assert.equal(toHex(wire(request.payload).data), data);
          assert.equal(request.validationPayload.message.data, data);
          const digest = hashTypedData(request.validationPayload);
          assert.equal(digest, expected);
          const signature = parseSignature(await signer.sign({ hash: digest }));
          await verifyGridPlusDigest(expected, signature, signer.address);
          if (data === "0x00" && kind === "SafeTx") {
            await assert.rejects(verifyGridPlusDigest(computeSafeTransactionHash(safeInput("0x")), signature, signer.address));
          }
        }
      });
    }

    await t.test("arrays, fixed bytes, integer zero and oversized prehash", () => {
      const typed = { domain: {}, primaryType: "Example", types: { EIP712Domain: [], Example: [
        { name: "items", type: "bytes[]" }, { name: "flag", type: "bytes1" },
        { name: "count", type: "uint256" }, { name: "text", type: "string" },
      ] }, message: { items: [...values], flag: "0x00", count: 0, text: "hello" } };
      const request = build(typed);
      const message = wire(request.payload);
      assert.deepEqual(message.items.map((item: Buffer) => toHex(item)), values);
      assert.equal(toHex(message.flag), "0x00");
      assert.equal(Number(message.count), 0);
      assert.equal(hashTypedData(request.validationPayload), hashTypedData(typed as never));
      typed.message.text = "x".repeat(5000);
      assert.equal(toHex(build(typed).prehash), hashTypedData(typed as never));
    });

    await t.test("legacy signatures survive SDK parsing and Chrome transport without pre-normalization", async () => {
      for (const chainId of [1, 8453, 42161]) {
        const tx = { type: "legacy", chainId, nonce: 0, gas: 21000n, gasPrice: 1n, to: signer.address, value: 1n } as const;
        const payload = serializeTransaction(tx);
        const { requestData } = sdk.buildTransaction({
          data: { payload, curveType: 0, hashType: 1, encodingType: 4, signerPath: [0x8000002c, 0x8000003c, 0x80000000, 0, 0] },
          fwConstants: sdk.getFwVersionConst(Buffer.from([9, 18, 0])),
        });
        const signed = await signer.sign({ hash: keccak256(payload) });
        const der = signatureExport(Buffer.from(signed.slice(2, 130), "hex"));
        const reply = Buffer.concat([Buffer.from(signer.publicKey.slice(2), "hex"), der]);
        const { sig } = sdk.parseGenericSigningResponse(reply, 0, requestData);
        const transported = JSON.parse(JSON.stringify(sig, (_, v) => typeof v === "bigint" ? Number(v) : v));
        assert.equal(await verifyGridPlusTransaction(tx, transported, signer.address), await signer.signTransaction(tx));
      }
    });

    await t.test("nested arrays use the original EIP-712 preimage in a single generic frame", async () => {
      const h = await offscreenHarness();
      for (const [type, rows] of [
        ["uint256[][]", [[1, 2], [3, 4]]],
        ["bytes[][2]", [["0x00", "0x"], []]],
        ["uint8[2][]", [[0, 1], [2, 3]]],
        ["Item[1][1]", [[{ value: 7 }]]],
        ["uint32[][][]", []],
      ] as const) {
        const typed = {
          domain: { name: "WalletChan", chainId: 1 }, primaryType: "Batch",
          types: {
            EIP712Domain: [{ name: "chainId", type: "uint256" }, { name: "name", type: "string" }],
            Batch: [{ name: "details", type: "Details" }],
            Details: [{ name: "rows", type }], Item: [{ name: "value", type: "uint8" }],
          }, message: { details: { rows } },
        };
        const expected = hashTypedData(typed as never);
        const before = h.state.calls.length;
        const intake = validateEIP712TypedData("eth_signTypedData_v4", JSON.stringify(typed));
        assert.equal(intake.valid, true, intake.error);
        await signTyped(h, JSON.parse(intake.sanitized!));
        assert.equal(h.state.calls.length, before + 1);
        const request = h.state.calls.at(-1);
        assert.equal(request.currency, undefined);
        assert.equal(request.data.protocol, undefined);
        const { isGeneric, requestData } = sdk.buildTransaction({
          ...request, fwConstants: sdk.getFwVersionConst(Buffer.from([9, 18, 0])),
        });
        assert.equal(isGeneric, true);
        const frame: Buffer = requestData.payload;
        assert.equal(frame.readUInt32LE(0), 1); // NONE, not an EVM transaction
        assert.equal(frame[4], 1); // keccak256
        assert.equal(frame[5], 0); // secp256k1
        assert.equal(frame.readUInt16LE(31), 66);
        const bytes = toHex(frame.subarray(33, 99));
        assert.equal(bytes.slice(0, 6), "0x1901");
        assert.equal(keccak256(bytes), expected);
        // Synthetic device response: uncompressed public key and DER signature.
        const signed = await signer.sign({ hash: keccak256(bytes) });
        const der = signatureExport(Buffer.from(signed.slice(2, 130), "hex"));
        const reply = Buffer.concat([Buffer.from(signer.publicKey.slice(2), "hex"), der]);
        const { sig } = sdk.parseGenericSigningResponse(reply, 0, requestData);
        await verifyGridPlusDigest(expected, sig, signer.address);
        const changed = hashTypedData({ ...typed, domain: { ...typed.domain, chainId: 2 } } as never);
        await assert.rejects(verifyGridPlusDigest(changed, sig, signer.address));
      }
    });

    await t.test("personal_sign preserves message length, bytes and signer", async () => {
      for (const raw of [...values, toHex("WalletChan ✓"), toHex(0n, { size: 32 })]) {
        const { payload, msg } = build(raw, "signPersonal");
        // Personal messages include a display flag before the length field.
        const length = payload.readUInt16LE(26);
        const wireMessage = toHex(payload.subarray(28, 28 + length));
        assert.equal(wireMessage, raw);
        assert.equal(toHex(msg), raw);
        const signature = parseSignature(await signer.signMessage({ message: { raw: wireMessage } }));
        await verifyGridPlusMessage(raw, signature, signer.address);
        if (raw === "0x00") await assert.rejects(verifyGridPlusMessage("0x", signature, signer.address));
      }
      const raw = toHex("x".repeat(5000));
      assert.equal(toHex(build(raw, "signPersonal").prehash), hashMessage({ raw }));
    });
  });
}

const permit = {
  domain: { name: "Permit2", chainId: 1 },
  primaryType: "PermitBatch",
  types: {
    EIP712Domain: [{ name: "name", type: "string" }, { name: "chainId", type: "uint256" }],
    PermitBatch: [{ name: "details", type: "PermitDetails[]" }, { name: "spender", type: "address" },
      { name: "sigDeadline", type: "uint256" }],
    PermitDetails: [{ name: "token", type: "address" }, { name: "amount", type: "uint160" },
      { name: "expiration", type: "uint48" }, { name: "nonce", type: "uint48" }],
  },
  message: { details: [{ token: signer.address, amount: 5, expiration: 1000, nonce: 0 }],
    spender: zeroAddress, sigDeadline: 1000 },
};

function matrix(type: string, rows: unknown) {
  return { domain: {}, types: { EIP712Domain: [], Matrix: [{ name: "rows", type }] },
    primaryType: "Matrix", message: { rows } };
}

test("one-dimensional arrays, Permit2 and unused matrix declarations retain structured review", async () => {
  const h = await offscreenHarness();
  const unused = { ...permit, types: { ...permit.types, Other: [{ name: "data", type: "bytes[][]" }] } };
  for (const payload of [permit, unused, matrix("uint8[2]", [1, 2]), matrix("bytes[]", ["0x00"])]) {
    await signTyped(h, payload);
    const request = h.state.calls.at(-1);
    assert.equal(request.currency, "ETH_MSG");
    assert.equal(request.data.protocol, "eip712");
    assert.equal(request.data.payload, payload);
  }
});

test("invalid nested array data fails before the device prompt", async () => {
  const h = await offscreenHarness();
  for (const payload of [matrix("uint8[2][]", [[1]]), matrix("uint8[][]", [[256]]),
    matrix("uint256[][]", [1]), matrix("Unknown[][]", [])]) {
    await assert.rejects(signTyped(h, payload));
  }
  assert.equal(h.state.calls.length, 0);
});

test("neither signing route retries rejection, timeout or INVALID_MSG", async () => {
  const h = await offscreenHarness();
  for (const payload of [permit, matrix("uint256[][]", [[1, 2]])]) {
    for (const code of [132, 131, 128]) {
      const before = h.state.calls.length;
      h.state.failure = Object.assign(new Error("device failure"), { responseCode: code });
      await assert.rejects(signTyped(h, payload), error => error === h.state.failure);
      assert.equal(h.state.calls.length, before + 1);
    }
  }
});
