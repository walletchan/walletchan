import assert from "node:assert/strict";
import path from "node:path";
import { chromium, expect, type Page } from "@playwright/test";
import { URDecoder } from "@ngraveio/bc-ur";
import { decode, type TagDecoder } from "cborg";
import jsQR from "jsqr";
import { bytesToHex, createPublicClient, hashTypedData, http, keccak256, parseTransaction, recoverAddress, hashMessage, toHex, type Hex } from "viem";
import { WALLETCHAN_SITE_HOST } from "../../src/constants/externalUrls";
import { getOnboardingPage, waitForExtensionWorker, startDappServer } from "../extension-runtime-qa-support";
import { connectQaDapp } from "../extension-dapp-qa-support";
import { card, pixels, svg } from "./emulator";

const device = card();
const build = path.resolve("build");
const context = await chromium.launchPersistentContext("", {
  channel: "chromium", headless: true, viewport: { width: 900, height: 820 },
  args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost", `--disable-extensions-except=${build}`, `--load-extension=${build}`],
});
context.setDefaultTimeout(12000);
const unexpected: string[] = [];
await context.route(/^https?:/, route => {
  const { hostname, pathname } = new URL(route.request().url());
  if (hostname === "127.0.0.1" || hostname === "localhost") return route.continue();
  if (hostname === WALLETCHAN_SITE_HOST && pathname.startsWith("/api/")) {
    if (pathname === "/api/portfolio") return route.fulfill({ json: { tokens: [], positions: [], chains: [] } });
    if (pathname === "/api/swap/token-list" || pathname === "/api/gas/pimlico/1") {
      return route.fulfill({ status: 503, json: { error: "Offline fixture" } });
    }
    unexpected.push(pathname);
  }
  return route.abort();
});
context.on("weberror", event => console.error(event.error()));
const server = await startDappServer();
const capture = async (page: Page, stage: string) => {
  if (process.argv.includes("--capture")) await page.screenshot({ path: `../../_temp/shell-${stage}.png` });
};
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

// Try the displayed size first. Retrying a static QR at the same scale yields identical pixels.
async function readFrame(page: Page, png: Buffer) {
  const source = "data:image/png;base64," + png.toString("base64");
  for (const size of [320, 384, 416]) {
    const gray = await pixels(page, source, size);
    const rgba = new Uint8ClampedArray(gray.length * 4);
    for (let j = 0; j < gray.length; j++) {
      rgba.fill(gray[j], 4 * j, 4 * j + 3);
      rgba[4 * j + 3] = 255;
    }
    const frame = jsQR(rgba, 480, 480);
    if (frame) return { data: frame.data, gray };
  }
}

// Outgoing requests can be much larger than the 512-byte account/signature scanner limit.
async function readSigningRequest(page: Page) {
  const qr = page.getByRole("img", { name: "Signing request QR code" });
  const decoder = new URDecoder();
  const frames = new Map<string, Buffer>();
  const started = Date.now();
  let deadline = started + 12_000;
  while (!decoder.isComplete() && Date.now() < deadline) {
    const png = await qr.screenshot();
    const frame = await readFrame(page, png);
    if (!frame || frames.has(frame.data)) continue;
    assert(decoder.receivePart(frame.data), "Unexpected QR frame");
    frames.set(frame.data, frame.gray);
    if (frames.size === 1 && !decoder.isComplete()) {
      // Allow five full 200 ms animation cycles to catch frames missed during screenshots.
      const count = decoder.expectedPartCount();
      assert(count > 0 && count <= 128, "Invalid Shell frame count");
      deadline += count * 5 * 200;
    }
  }
  assert(decoder.isSuccess(), `Incomplete signing request after ${frames.size} distinct frames`);
  const ur = decoder.resultUR();
  assert.equal(ur.type, "eth-sign-request");
  const tags: TagDecoder[] = [];
  tags[37] = tags[304] = value => value;
  const request = decode(ur.cbor, { useMaps: true, tags, rejectDuplicateMapKeys: true });
  assert(request instanceof Map);
  const payload = request.get(2);
  assert(payload instanceof Uint8Array);
  console.log("Read signing request", payload.length, "bytes in", frames.size, "frames");
  return { data: bytesToHex(payload), frames: [...frames.values()] };
}

async function camera(page: Page, ur: string) {
  const data = await pixels(page, svg(ur));
  await page.evaluate(gray => {
    navigator.mediaDevices.getUserMedia = async () => {
      const frame = atob(gray);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 480;
      const ctx = canvas.getContext("2d")!;
      const image = ctx.createImageData(480, 480);
      for (let i = 0; i < frame.length; i++) {
        image.data.fill(frame.charCodeAt(i), 4*i, 4*i+3);
        image.data[4*i+3] = 255;
      }
      const stream = canvas.captureStream(10);
      const timer = setInterval(() => {
        if (stream.active) ctx.putImageData(image, 0, 0);
        else clearInterval(timer);
      }, 100);
      return stream;
    };
  }, data.toString("base64"));
}

try {
  const worker = await waitForExtensionWorker(context);
  worker.on("console", message => { if (message.type() === "error") console.error(message.text().slice(0,200)); });
  const id = new URL(worker.url()).host;
  const page = await getOnboardingPage(context, id);
  await button(page, "Import or connect existing account").click();
  await page.getByText("Keycard Shell", { exact: true }).click();
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => { throw new DOMException("Denied", "NotAllowedError"); };
  });
  await button(page, "Scan account QR").click();
  await page.getByText(/Allow camera access/).waitFor();
  await page.evaluate(() => {
    navigator.mediaDevices.enumerateDevices = async () =>
      ["Built-in", "USB"].map(label => ({ kind: "videoinput", deviceId: label, label } as MediaDeviceInfo));
    navigator.mediaDevices.getUserMedia = async constraints => {
      if (constraints?.video !== true) throw new DOMException("USB disconnected", "NotFoundError");
      const canvas = document.createElement("canvas");
      const stream = canvas.captureStream(5);
      canvas.getContext("2d")!.fillRect(0, 0, 300, 150);
      return stream;
    };
  });
  await button(page, "Start camera").click();
  const cameras = page.getByRole("combobox", { name: "Camera" });
  await cameras.selectOption("USB");
  await page.getByText(/Camera unavailable/).waitFor();
  await expect(cameras).toHaveValue("");
  await cameras.selectOption("Built-in");
  await expect(page.locator("video")).toHaveCount(0);
  await cameras.selectOption("");
  console.log("Verified camera selection after a failed switch");
  await camera(page, device.ur);
  await button(page, "Start camera").click();
  await page.getByLabel(`Select ${device.account.address}`).waitFor({ state: "attached" });
  await capture(page, "picker");
  const viewport = page.viewportSize()!;
  await page.setViewportSize({ width: 360, height: 650 });
  const addressTitle = page.getByTitle(device.account.address, { exact: true });
  await expect(addressTitle).toHaveText(/^0x[0-9a-f]+\.\.\.[0-9a-f]+$/i);
  assert(await addressTitle.evaluate(node => node.clientHeight <= Math.ceil(parseFloat(getComputedStyle(node).lineHeight))));
  await page.setViewportSize(viewport);
  await button(page, "Continue").click();
  assert.equal((await worker.evaluate(async () => (await chrome.storage.local.get("accounts")).accounts))?.length ?? 0, 0);
  await page.getByLabel("Password", { exact: true }).fill("walletchan-qa-password");
  await page.getByLabel("Confirm password", { exact: true }).fill("walletchan-qa-password");
  await button(page, "Create wallet").click();
  await page.getByRole("heading", { name: "Your wallet is ready" }).waitFor();
  const [stored] = await worker.evaluate(async () => (await chrome.storage.local.get("accounts")).accounts);
  const { address, hdPath, deviceId } = device.account;
  assert.deepEqual(stored, { type: "keycardShell", id: stored.id, createdAt: stored.createdAt, address, hdPath, hdIndex: 0, deviceId });
  console.log("Verified camera import and public account storage");
  for (const message of [{ type: "setSidePanelMode", enabled: false }, { type: "ensureNetworksInfo" }]) {
    assert((await page.evaluate(msg => chrome.runtime.sendMessage(msg), message)).success);
  }
  const dapp = await context.newPage();
  await dapp.goto(server.origin);
  await connectQaDapp(dapp, id, "__walletQa");
  let previous: string | undefined;
  const sign = async (method: string, params: unknown[], digest: (data: Hex) => Hex) => {
    await dapp.evaluate(({ method, params }) => {
      const qa = (window as any).__walletQa;
      delete qa.result;
      void qa.provider.request({ method, params })
        .then((value: string) => { qa.result = { value }; }).catch((error: Error) => { qa.result = { error: error.message }; });
    }, { method, params });
    const action = method === "eth_sendTransaction" ? "Confirm" : "Sign";
    let confirmation: Page | undefined;
    await expect.poll(async () => {
      for (const candidate of context.pages()) {
        if (await button(candidate, action).isVisible().catch(() => false)) { confirmation = candidate; return true; }
      }
      return false;
    }, { timeout: 20000 }).toBe(true);
    const [signing] = await Promise.all([
      context.waitForEvent("page", { predicate: p => p.url().includes("keycard-sign") }),
      button(confirmation!, action).click(),
    ]);
    const title = method === "personal_sign" ? "Message request"
      : method === "eth_signTypedData_v4" ? "Typed data request" : "Transaction request";
    await expect(signing.getByRole("heading", { name: title })).toBeVisible();
    await expect(signing.getByText(method === "eth_sendTransaction" ? "Shell QA" : "Ethereum", { exact: true })).toBeVisible();
    await expect(signing.getByText("Signing account", { exact: true })).toBeVisible();
    await expect(signing.getByTitle(address, { exact: true })).toHaveText(address);
    const { data, frames } = await readSigningRequest(signing);
    await capture(signing, method === "personal_sign" && frames.length > 1 ? `message-${frames.length}-frames` : method);
    const hash = digest(data);
    const response = device.sign(hash, frames);
    if (previous) {
      await camera(signing, previous);
      await button(signing, "Scan signature").click();
      await signing.getByText(/Signature does not match/).waitFor();
      assert.equal(await dapp.evaluate(() => (window as any).__walletQa.result), undefined);
      console.log("Rejected a previous response and kept this review active");
    }
    previous = response;
    await camera(signing, response);
    await button(signing, "Scan signature").click();
    await dapp.waitForFunction(() => Boolean((window as any).__walletQa.result));
    const result = await dapp.evaluate(() => (window as any).__walletQa.result);
    assert.equal(result.error, undefined);
    if (action === "Sign") assert.equal(await recoverAddress({ hash, signature: result.value }), address);
    console.log("Verified", method, "via both QR scanners");
    await expect.poll(async () => confirmation!.isClosed() ||
      !await button(confirmation!, action).isVisible().catch(() => false)).toBe(true);
    return result.value as Hex;
  };
  for (const text of ["WalletChan", "a".repeat(1024), "b".repeat(5000)]) {
    const message = toHex(text);
    await sign("personal_sign", [message, address], data => {
      assert.equal(data, message);
      return hashMessage({ raw: message });
    });
  }
  const typed = { domain: { name: "WalletChan QA", version: "1", chainId: 1 }, types: { Review: [{ name: "text", type: "string" }] }, primaryType: "Review", message: { text: "Full typed data acceptance" } } as const;
  await sign("eth_signTypedData_v4", [address, JSON.stringify(typed)], () => hashTypedData(typed));
  if (process.env.SHELL_TEST_RPC) {
    const rpc = new URL(process.env.SHELL_TEST_RPC);
    assert(rpc.protocol === "http:" && rpc.hostname === "127.0.0.1");
    const client = createPublicClient({ transport: http(rpc.href) });
    assert.equal(await client.getChainId(), 31337);
    await client.request({ method: "anvil_setBalance" as never, params: [address, "0xDE0B6B3A7640000"] as never });
    const ui = await context.newPage();
    await ui.goto(`chrome-extension://${id}/index.html`);
    const added = await ui.evaluate(rpcUrl => chrome.runtime.sendMessage({ type: "addNetwork", chainName: "Shell QA", entry: {
      chainId: 31337, rpcUrl, isCustom: true, nativeCurrency: { name: "Test Ether", symbol: "ETH", decimals: 18 },
    } }), rpc.href);
    assert(added.success);
    await ui.close();
    await dapp.evaluate(async () => (window as any).__walletQa.provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x7a69" }] }));
    const to = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
    const nonce = await client.getTransactionCount({ address });
    const hash = await sign("eth_sendTransaction", [{ from: address, to, value: "0x1", gas: "0x5208", data: "0x" }], data => {
      const tx = parseTransaction(data);
      assert.equal(tx.type, "eip1559");
      assert.equal(tx.chainId, 31337);
      assert.equal(tx.nonce, nonce);
      assert.equal(tx.to?.toLowerCase(), to.toLowerCase());
      assert.equal(tx.value, 1n);
      assert(!tx.data || tx.data === "0x");
      return keccak256(data);
    });
    const receipt = await client.waitForTransactionReceipt({ hash, timeout: 12000 });
    assert.equal(receipt.status, "success");
    assert.equal(receipt.from.toLowerCase(), address.toLowerCase());
    assert.equal(await client.getTransactionCount({ address }), nonce + 1);
    console.log("Verified one mined EIP-1559 transfer on Anvil");
  }
  const extra = await context.newPage();
  await extra.goto(`chrome-extension://${id}/index.html?route=add-keycardShell`);
  await button(extra, "Scan account QR").waitFor();
  await capture(extra, "setup");
  await camera(extra, device.ur);
  await button(extra, "Scan account QR").click();
  const second = card(false, 1).account;
  await expect(extra.getByLabel(`Select ${address}`)).toBeDisabled();
  await expect(extra.getByLabel(`Select ${second.address}`)).toBeChecked();
  await button(extra, "Load 5 more").click();
  const tenth = card(false, 9).account;
  await expect(extra.getByLabel(`Select ${tenth.address}`)).not.toBeChecked();
  for (let i = 0; i < 3; i++) await button(extra, "Load 5 more").click();
  const rows = extra.getByRole("checkbox", { name: /^Select 0x/ });
  await expect(rows).toHaveCount(25);
  // Row 0 was already imported and row 1 was preselected.
  for (let i = 2; i <= 20; i++) await rows.nth(i).press("Space");
  await expect(rows.nth(21)).toBeDisabled();
  await expect(button(extra, "Add 20 accounts")).toBeEnabled();
  await rows.nth(20).press("Space");
  await expect(rows.nth(21)).toBeEnabled();
  await expect(rows.first()).toBeDisabled();
  for (let i = 19; i >= 2; i--) await rows.nth(i).press("Space");
  console.log("Verified the 20-account limit and keyboard deselection");
  await button(extra, "Add 1 account").click();
  await expect.poll(async () => worker.evaluate(async () =>
    (await chrome.storage.local.get("accounts")).accounts.map((row: { address: string }) => row.address)
  )).toEqual([address, second.address]);
  console.log("Verified re-import selects the next unused address");
} catch (error) {
  for (const page of context.pages()) console.error(page.url(), (await page.locator("body").innerText({ timeout: 1000 }).catch(() => "")).slice(0, 650));
  throw error;
} finally {
  server.server.close();
  await context.close();
  assert.deepEqual(unexpected, [], "Unexpected WalletChan API calls");
}
