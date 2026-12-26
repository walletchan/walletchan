import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { chromium, type BrowserContext, type Page } from "@playwright/test";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createPublicClient, http, type PublicClient } from "viem";
import { completeQaOnboarding } from "./extension-onboarding-qa-support";

interface BunkerFixture {
  context: BrowserContext;
  page: Page;
  client: PublicClient;
  extensionId: string;
  proxyRpc: string;
  out: string;
  errors: string[];
}

interface BunkerOptions {
  out: string;
  registration: "worker" | "manager";
  skipCaptureWithCode?: boolean;
  logErrors?: boolean;
  intercept?: (request: { method: string; id: unknown }, client: PublicClient) =>
    { status: number; code: number; message: string } | void | Promise<void>;
}

async function registeredExtensionId(context: BrowserContext, registration: BunkerOptions["registration"]) {
  if (registration === "worker") {
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    return new URL(worker.url()).host;
  }
  // Let Chromium finish registering unpacked extensions before reading its worker.
  const extensionManager = await context.newPage();
  await extensionManager.goto("chrome://extensions/");
  await extensionManager.locator("extensions-item").waitFor();
  const extensionId = await extensionManager.locator("extensions-item").first().getAttribute("id");
  assert.ok(extensionId, "unpacked extension is registered");
  return extensionId;
}

export async function withBunkerQa(options: BunkerOptions, run: (fixture: BunkerFixture) => Promise<void>) {
  const { out, registration, intercept } = options;
  const errors: string[] = [];
  const port = 20400 + process.pid % 1000, rpc = `http://127.0.0.1:${port}`;
  const node = spawn("anvil", ["--port", String(port), "--host", "127.0.0.1", "--chain-id", "11155111", "--silent"], { stdio: "ignore" });
  const client = createPublicClient({ cacheTime: 0, transport: http(rpc, { retryCount: 0 }) });
  // Disposable compatibility proxy: never touches the user's configured browser/profile.
  const proxyRpc = `http://127.0.0.1:${port + 1000}`;
  const proxy = createServer(async (req, res) => {
    try {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(Buffer.from(chunk));
      const body = Buffer.concat(chunks).toString();
      if (intercept) {
        const request = JSON.parse(body);
        const failure = await intercept(request, client);
        if (failure) {
          const { status, code, message } = failure;
          res.writeHead(status, { "content-type": "application/json" });
          res.end(JSON.stringify({ jsonrpc: "2.0", id: request.id, error: { code, message } }));
          return;
        }
      }
      const upstream = await fetch(rpc, { method: "POST", headers: { "content-type": "application/json" }, body });
      res.writeHead(upstream.status, { "content-type": "application/json" });
      res.end(await upstream.text());
    } catch { res.writeHead(503); res.end(); }
  });
  let profile: string | undefined;
  let context: BrowserContext | undefined;
  try {
    await new Promise<void>((resolve, reject) => {
      proxy.once("error", reject);
      proxy.listen(port + 1000, "127.0.0.1", resolve);
    });
    profile = await mkdtemp(path.join(os.tmpdir(), "bunker-execution-"));
    await mkdir(out, { recursive: true });
    const build = path.resolve(process.env.BUNKER_QA_BUILD ?? "build");
    context = await chromium.launchPersistentContext(profile, {
      channel: "chromium", headless: true, viewport: { width: 420, height: 800 },
      ...(registration === "manager" ? { ignoreDefaultArgs: ["--disable-extensions"] } : {}),
      args: [`--disable-extensions-except=${build}`, `--load-extension=${build}`, "--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
    });
    context.on("page", (page) => page.on("pageerror", (e) => errors.push(e.message)));
    let ready = false;
    for (let i = 0; i < 50; i++) { try { await client.getChainId(); ready = true; break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
    assert.ok(ready);
    for (const name of ["factory", "singleton", "multiSend", "Safe4337Module", "SafeModuleSetup", "EntryPoint"]) {
      const fixture = JSON.parse(await readFile(new URL(`../tests/safeBunker/fixtures/${name}.json`, import.meta.url), "utf8"));
      await client.request({ method: "anvil_setCode" as any, params: [fixture.address, fixture.runtime] as any });
    }
    const extensionId = await registeredExtensionId(context, registration);
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/onboarding.html`);
    await completeQaOnboarding(page, { wallet: "privateKey", password: "bunker-qa-synthetic-master", privateKey: "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80", bankrApiKey: "unused-synthetic" });
    await run({ context, page, client, extensionId, proxyRpc, out, errors });
  } catch (error) {
    const failed = context?.pages().find(page => page.url().includes("/index.html"));
    if (failed && (!options.skipCaptureWithCode || await failed.locator("code").count() === 0)) {
      await failed.screenshot({ path: `${out}/failure.png`, fullPage: true });
      await writeFile(`${out}/failure.txt`, await failed.locator("body").innerText());
    }
    if (options.logErrors) console.error(errors);
    throw error;
  } finally {
    try {
      await context?.close();
    } finally {
      proxy.closeAllConnections();
      await new Promise<void>(resolve => proxy.close(() => resolve()));
      node.kill("SIGTERM");
      if (profile) await rm(profile, { recursive: true, force: true });
    }
  }
}

export async function deployBunkerFixture({ page, client, extensionId, proxyRpc }: BunkerFixture) {
  await page.evaluate(async (rpc) => {
    const { networksInfo = {} } = await chrome.storage.sync.get("networksInfo");
    await chrome.storage.sync.set({ networksInfo: { ...networksInfo, "Ethereum Sepolia": { chainId: 11155111, rpcUrl: rpc } } });
    await chrome.runtime.sendMessage({ type: "setSidePanelMode", enabled: false });
  }, proxyRpc);
  await page.goto(`chrome-extension://${extensionId}/index.html`);
  await page.getByRole("button", { name: "Choose account" }).waitFor({ timeout: 30000 });
  const created = await page.evaluate(async () => {
    const source = await chrome.runtime.sendMessage({ type: "saveSeedPhraseOnly", generate: true, mnemonic: "" });
    if (!source.success) throw new Error(source.error);
    const draft = await chrome.runtime.sendMessage({ type: "createSafeBunkerDraft", seedGroupId: source.group.id, chainId: 11155111 });
    const id = draft.draft?.id;
    if (!draft.success) throw new Error(draft.error);
    const preparation = await chrome.runtime.sendMessage({ type: "prepareSafeBunker", id });
    if (!preparation.success) throw new Error(preparation.error);
    const payer = (await chrome.runtime.sendMessage({ type: "getAccounts" }))[0];
    const estimate = await chrome.runtime.sendMessage({ type: "estimateSafeBunkerDeployment", id, payerId: payer.id });
    if (!estimate.success) throw new Error(estimate.error);
    const deployment = await chrome.runtime.sendMessage({ type: "deploySafeBunker", id, payerId: payer.id, gas: estimate.gas, remember: false });
    if (!deployment.success) throw new Error(deployment.error);
    return { id, accountId: preparation.view.id, payerId: payer.id };
  });
  await client.request({ method: "anvil_mine" as any, params: ["0x3"] as any });
  const reconciled = await page.evaluate(id => chrome.runtime.sendMessage({ type: "reconcileSafeBunker", id }), created.id);
  assert.ok(reconciled.success, JSON.stringify(reconciled));
  return created;
}
