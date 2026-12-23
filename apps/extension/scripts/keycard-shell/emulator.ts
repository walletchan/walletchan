import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { HDKey } from "@scure/bip32";
import { chromium, type Page } from "@playwright/test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QRCodeSVG } from "qrcode.react";
import { bytesToHex, hashMessage, hexToBytes, keccak256, recoverAddress, serializeTransaction, toHex, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { buildSafeTransactionTypedData } from "../../src/chrome/safe/transactionHash";
import { parseShellExport } from "../../src/chrome/keycardShell/derive";
import { shellTypedData } from "../../src/chrome/keycardShell/typedData";
import { buildShellRequest, parseShellSignature, type ShellRequest } from "../../src/chrome/keycardShell/protocol";
import { requestFrames, shellScanner } from "../../src/components/KeycardShell/frames";

// The upstream host card supplies a fixed test chain code. No real card inputs.
const root = Buffer.alloc(32, 3);
const synthetic = new HDKey({ privateKey: root, chainCode: Buffer.alloc(32, 0x51) });
const origin = Buffer.from("8000002c8000003c80000000", "hex");

function driver(mode: string, key: Uint8Array, path: Buffer, args: Uint8Array[] = []) {
  const executable = process.env.SHELL_TEST_DRIVER;
  assert(executable, "Set SHELL_TEST_DRIVER to the local test_walletchan executable");
  const result = spawnSync(executable, [], { input: Buffer.concat([
    Buffer.from(mode), Buffer.alloc(32, 1), Buffer.alloc(32, 2), key, Buffer.of(path.length), path, ...args,
  ]), timeout: 30000 });
  if (result.error) throw result.error;
  if (result.status === 0 && result.stderr.length) process.stderr.write(result.stderr);
  assert.equal(result.status, 0, String(result.stdout) + String(result.stderr));
  const response = /OUTPUT (\S+)/.exec(String(result.stdout));
  assert(response);
  return response[1];
}

export function card(legacy = false, index = 0) {
  const ur = driver(legacy ? "L" : "E", root, origin);
  const exported = parseShellExport(shellScanner("crypto-hdkey")(ur)!);
  const key = (legacy ? synthetic : synthetic.deriveChild(0)).deriveChild(index).privateKey!;
  const child = Buffer.alloc(legacy ? 4 : 8);
  child.writeUInt32BE(index, child.length - 4);
  const account = { type: "keycardShell" as const, id: "test", createdAt: 1,
    deviceId: exported.deviceId, ...exported.derive(index) };
  assert.equal(account.address, privateKeyToAccount(bytesToHex(key)).address);
  assert.equal(account.hdPath, "m/44'/60'/0'/" + (legacy ? "" : "0/") + index);
  return { account, ur, sign(hash: Hex, frames: Buffer[], reject = false) {
    const der = secp256k1.sign(hexToBytes(hash), key, { prehash: false, format: "der" });
    const pub = secp256k1.getPublicKey(key, false);
    const reply = Buffer.concat([Buffer.of(0xa0, 0x81, 67 + der.length, 0x80, 65), pub, der]);
    return driver(reject ? "R" : "S", key, Buffer.concat([origin, child]),
      [hexToBytes(hash), Buffer.of(reply.length), reply, Buffer.of(frames.length), ...frames]);
  }};
}

export function svg(value: string) {
  return renderToStaticMarkup(createElement(QRCodeSVG as React.ComponentType<{ value: string; level: string; size: number }>, { value, level: "L", size: 384 }));
}

export async function pixels(page: Page, source: string, size = 384) {
  const data = await page.evaluate(async ({ markup, size }) => {
    const image = new Image();
    image.src = markup.startsWith("data:") ? markup : "data:image/svg+xml;base64," + btoa(markup.includes("xmlns=") ? markup : markup.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" '));
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 480;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 480, 480);
    const inset = (canvas.width - size) / 2;
    ctx.drawImage(image, inset, inset, size, size);
    const rgba = ctx.getImageData(0, 0, 480, 480).data;
    let str = "";
    for (let i = 0; i < rgba.length; i += 4) str += String.fromCharCode(rgba[i]);
    return btoa(str);
  }, { markup: source, size });
  return Buffer.from(data, "base64");
}

export async function exercise() {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const standard = card();
    const legacy = card(true, 3);
    const check = async (kind: ShellRequest["kind"], data: Hex, hash: Hex, chainId = 1, device = standard) => {
      const request = { account: device.account, opId: "test", data, kind, chainId };
      const id = "12345678-1234-4321-9876-abcdef012345";
      const frames = requestFrames(buildShellRequest(request, id));
      const images = await Promise.all(frames.map(frame => pixels(page, svg(frame))));
      if (images.length > 1) images.unshift(images.pop()!);
      const response = device.sign(hash, images);
      const sig = parseShellSignature(shellScanner("eth-signature")(response)!, id, request);
      assert.equal(await recoverAddress({ hash, signature: { ...sig, v: BigInt(27 + sig.v) } }), device.account.address);
      console.log("Verified", { kind, chainId, frames: frames.length, path: device.account.hdPath });
      if (kind === 3) assert.equal(device.sign(hash, images, true), "refused");
    };
    const message = toHex("WalletChan");
    await check(3, message, hashMessage({ raw: message }));
    const tx = { to: legacy.account.address, gas: 21000n, value: 1n, nonce: 1 };
    const typed = serializeTransaction({ ...tx, type: "eip1559", chainId: 1, maxFeePerGas: 10n, maxPriorityFeePerGas: 1n });
    await check(4, typed, keccak256(typed));
    for (const chainId of [1, 8453, 42161, 11155111]) {
      const data = serializeTransaction({ ...tx, type: "legacy", gasPrice: 10n, chainId });
      await check(1, data, keccak256(data), chainId, legacy);
    }
    const eip712 = shellTypedData({ domain: { name: "WalletChan", chainId: 1 }, primaryType: "Mail",
      types: { Mail: [{ name: "contents", type: "string" }] }, message: { contents: "Test message" } });
    await check(2, eip712.data, eip712.hash);
    const safe = buildSafeTransactionTypedData({
      chainId: 8453, safeVersion: "1.4.1", safeAddress: "0x1111111111111111111111111111111111111111",
      transaction: {
        to: "0x2222222222222222222222222222222222222222", value: "1", data: "0x1234",
        operation: 0, safeTxGas: "0", baseGas: "0", gasPrice: "0", nonce: 7,
        gasToken: "0x0000000000000000000000000000000000000000",
        refundReceiver: "0x0000000000000000000000000000000000000000",
      },
    });
    const safeRequest = shellTypedData({ ...safe });
    await check(2, safeRequest.data, safeRequest.hash, 8453);
    const siwe = toHex([
      "example.org wants you to sign in with your Ethereum account:",
      standard.account.address, "", "WalletChan QA", "", "URI: https://example.org",
      "Version: 1", "Chain ID: 1", "Nonce: 12345678", "Issued At: 2026-01-01T00:00:00Z",
    ].join("\n"));
    await check(3, siwe, hashMessage({ raw: siwe }));
  } finally { await browser.close(); }
}
