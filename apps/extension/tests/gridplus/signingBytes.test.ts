import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { hashMessage, hashTypedData, parseSignature, toHex, zeroAddress, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { verifyGridPlusDigest, verifyGridPlusMessage } from "../../src/chrome/gridplus/verification";
import { buildSafeTransactionTypedData, computeSafeTransactionHash } from "../../src/chrome/safe/transactionHash";

const sdkPath = createRequire(import.meta.url).resolve("gridplus-sdk");
const { decodeFirstSync } = createRequire(sdkPath)("cbor");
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
    const expose = "{ buildEthereumMsgRequest, getFwVersionConst }";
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
