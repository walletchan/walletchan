/** Local simulator acceptance. Requires an explicit experimental simulator build. */
import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { completeOnboarding, getOnboardingPage, waitForExtensionWorker, startDappServer } from "./extension-runtime-qa-support";

import { connectQaDapp } from "./extension-dapp-qa-support";
import { recoverMessageAddress, recoverTypedDataAddress, toHex, createPublicClient, http } from "viem";

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const build = path.join(app, "build");
const profile = await mkdtemp(path.join(os.tmpdir(), "walletchan-gridplus-qa-"));
const output = process.env.GRIDPLUS_QA_OUTPUT || path.join(os.tmpdir(), "walletchan-gridplus-qa");
await mkdir(output, { recursive: true });
const context = await chromium.launchPersistentContext(profile, {
  channel: "chromium", headless: process.env.EXTENSION_QA_HEADLESS !== "0",
  viewport: { width: 360, height: 800 },
  args: [`--disable-extensions-except=${build}`, `--load-extension=${build}`],
});
let secretBroadcast = false;
const aborted = Symbol("aborted-onboarding-verified");
await context.exposeBinding("__reportGridPlusSecret", () => { secretBroadcast = true; });
await context.addInitScript(() => {
  if (location.protocol === "chrome-extension:" && typeof chrome !== "undefined" && chrome.runtime?.onMessage) chrome.runtime.onMessage.addListener((message) => {
    if (message?.privateKey || message?.stateData || message?.encryptedCredential) void (window as any).__reportGridPlusSecret();
  });
});
let page = context.pages()[0];
const dappServer = await startDappServer();
try {
  const simulator = await context.newPage();
  await simulator.goto("http://127.0.0.1:9003/connection");
  const generate = simulator.getByRole("button", { name: "Generate wallets", exact: true });
  if (!await generate.isVisible()) await simulator.getByRole("button", { name: "Setup", exact: true }).click();
  await generate.click();
  await simulator.getByText("Wallets Initialized", { exact: true }).waitFor({ timeout: 30_000 });
  await simulator.goto("http://127.0.0.1:9003/requests");
  const worker = await waitForExtensionWorker(context);
  worker.on("console", (message) => { if (message.type() === "error") console.error("Worker:", message.text().slice(0, 200)); });
  const id = new URL(worker.url()).host;
  const onboarding = await getOnboardingPage(context, id);
  const freshOnboarding = process.env.GRIDPLUS_QA_ONBOARDING === "1";
  if (freshOnboarding) {
    page = onboarding;
    await page.getByRole("button", { name: "Import or connect existing account", exact: true }).click();
    await page.getByText("GridPlus", { exact: true }).click();
  } else {
    await completeOnboarding(onboarding, "privateKey");
    page = await context.newPage();
    await page.goto(`chrome-extension://${id}/index.html?route=add-gridplus`);
  }
  page.on("pageerror", (error) => console.error("Page:", error.message));
  await page.getByLabel("Device ID", { exact: true }).waitFor({ timeout: 30_000 });
  await page.screenshot({ path: path.join(output, "pairing.png") });
  await page.evaluate(() => {
    (window as any).__gridPlusSecretBroadcast = false;
    const original = chrome.runtime.sendMessage.bind(chrome.runtime);
    (chrome.runtime as any).sendMessage = (...args: any[]) => {
      const result = (original as any)(...args);
      if (typeof args[0]?.type === "string" && args[0].type.startsWith("gridPlus") && result?.then) return result.then((response: any) => {
        if (args[0].type === "gridPlusOnboardingBegin") (window as any).__gridPlusTicket = response.deviceId;
        if (/"(?:privateKey|stateData|encryptedCredential)"/.test(JSON.stringify(response))) { (window as any).__gridPlusSecretBroadcast = true; void (window as any).__reportGridPlusSecret(); }
        return response;
      });
      return result;
    };
    chrome.runtime.onMessage.addListener((message) => {
      if (message?.privateKey || message?.stateData || message?.encryptedCredential) (window as any).__gridPlusSecretBroadcast = true;
    });
  });
  await page.getByLabel("Device ID", { exact: true }).fill(process.env.GRIDPLUS_QA_DEVICE || "SD0001");
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await expect.poll(async () => await page.getByLabel("Pairing code", { exact: true }).isVisible() || await page.getByRole("button", { name: freshOnboarding ? "Continue" : "Add 1 account", exact: true }).isVisible(), { timeout: 45_000 }).toBe(true);
  if (await page.getByLabel("Pairing code", { exact: true }).isVisible()) {
    await page.getByLabel("Pairing code", { exact: true }).fill(process.env.GRIDPLUS_QA_PAIRING_CODE || "12345678");
    await page.getByRole("button", { name: "Pair Lattice", exact: true }).click();
  }
  const add = page.getByRole("button", { name: freshOnboarding ? "Continue" : "Add 1 account", exact: true });
  try { await add.waitFor({ timeout: 45_000 }); }
  catch (error) { console.error("Setup screen:", await page.locator("body").innerText()); throw error; }
  await page.screenshot({ path: path.join(output, "accounts.png") });
  await add.click();
  if (freshOnboarding) {
    await page.getByLabel("Password", { exact: true }).waitFor();
    const beforePassword = await worker.evaluate(async () => chrome.storage.local.get(["encryptedVaultKeyMaster", "gridplusPairings", "accounts"]));
    assert.ok(!beforePassword.encryptedVaultKeyMaster && !beforePassword.gridplusPairings && !beforePassword.accounts?.length);
    const ticket = await page.evaluate(() => (window as any).__gridPlusTicket);
    assert.equal(typeof ticket, "string");
    const foreign = await context.newPage(); await foreign.goto(`chrome-extension://${id}/index.html`);
    const foreignScan = await foreign.evaluate((deviceId) => chrome.runtime.sendMessage({ type: "gridPlusScan", deviceId, scheme: "standard", startIndex: 0, count: 1, opId: crypto.randomUUID() }), ticket);
    assert.equal(foreignScan.success, false);
    await foreign.close();
    const earlyImport = await page.evaluate((deviceId) => chrome.runtime.sendMessage({ type: "gridPlusImport", deviceId, addresses: [] }), ticket);
    assert.equal(earlyImport.success, false);
    if (process.env.GRIDPLUS_QA_ABORT === "1") {
      await page.close();
      page = await context.newPage(); await page.goto(`chrome-extension://${id}/onboarding.html`);
      await page.getByRole("button", { name: "Create new wallet", exact: true }).waitFor();
      assert.equal((await page.evaluate((deviceId) => chrome.runtime.sendMessage({ type: "gridPlusScan", deviceId, scheme: "standard", startIndex: 0, count: 1, opId: crypto.randomUUID() }), ticket)).success, false);
      const afterClose = await worker.evaluate(async () => chrome.storage.local.get(["encryptedVaultKeyMaster", "gridplusPairings", "accounts"]));
      assert.ok(!afterClose.encryptedVaultKeyMaster && !afterClose.gridplusPairings && !afterClose.accounts?.length);
      throw aborted;
    }
    await page.getByLabel("Password", { exact: true }).fill("walletchan-qa-password");
    await page.getByLabel("Confirm password", { exact: true }).fill("walletchan-qa-password");
    await page.getByRole("button", { name: "Create wallet", exact: true }).click();
    await page.getByRole("heading", { name: "Your wallet is ready", exact: true }).waitFor({ timeout: 45_000 });
  }
  assert.equal((await page.evaluate(() => chrome.runtime.sendMessage({ type: "setSidePanelMode", enabled: false }))).success, true);
  assert.equal((await page.evaluate(() => chrome.runtime.sendMessage({ type: "ensureNetworksInfo" }))).success, true);
  await expect.poll(() => worker.evaluate(async () => ((await chrome.storage.local.get("accounts")).accounts || []).filter((account: { type: string }) => account.type === "gridplus").length), { timeout: 30_000 }).toBe(1);
  const accounts = await page.evaluate(() => chrome.runtime.sendMessage({ type: "getAccounts" }));
  const account = accounts.find((item: { type: string }) => item.type === "gridplus");
  assert.equal(account.address.toLowerCase(), "0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266");
  assert.equal(await page.evaluate(() => (window as any).__gridPlusSecretBroadcast), false);
  const record = await worker.evaluate(async () => (await chrome.storage.local.get("gridplusPairings")).gridplusPairings);
  assert.equal(record.version, 1);
  assert.equal(Object.keys(record.records).length, 1);
  assert.ok(Object.values(record.records).every((row: any) => row.encryptedCredential?.salt === "" && !row.privateKey && !row.stateData));
  const dapp = await context.newPage();
  await dapp.goto(dappServer.origin);
  await connectQaDapp(dapp, id, "__walletQa");
  const sign = async (method: string, payload: unknown) => {
    await dapp.evaluate(({ method, payload, address }) => {
      const qa = (window as any).__walletQa;
      delete qa.signature; delete qa.signError;
      void qa.provider.request({ method, params: method === "personal_sign" ? [payload, address] : [address, JSON.stringify(payload)] })
        .then((signature: string) => { qa.signature = signature; }).catch((error: Error) => { qa.signError = error.message; });
    }, { method, payload, address: account.address });
    let confirmation: typeof page | undefined;
    await expect.poll(async () => {
      for (const candidate of context.pages().filter((item) => item.url().startsWith(`chrome-extension://${id}/index.html`))) {
        if (await candidate.getByRole("button", { name: "Sign", exact: true }).isVisible().catch(() => false)) { confirmation = candidate; break; }
      }
      return Boolean(confirmation);
    }, { timeout: 30_000 }).toBe(true);
    const signButton = confirmation!.getByRole("button", { name: "Sign", exact: true });
    await signButton.waitFor({ timeout: 30_000 });
    await confirmation!.screenshot({ path: path.join(output, `${method}.png`) });
    await signButton.click();
    await simulator.getByRole("button", { name: "Approve", exact: true }).click({ timeout: 30_000 });
    try { await dapp.waitForFunction(() => Boolean((window as any).__walletQa.signature || (window as any).__walletQa.signError), undefined, { timeout: 30_000 }); }
    catch (error) {
      console.error("Confirmation after device approval:", confirmation!.isClosed() ? "closed" : await confirmation!.locator("body").innerText());
      console.error("Pending state:", await worker.evaluate(async () => chrome.storage.local.get(["pendingSignatureRequests", "signatureResults"])));
      throw error;
    }
    const result = await dapp.evaluate(() => ({ signature: (window as any).__walletQa.signature, error: (window as any).__walletQa.signError }));
    assert.equal(result.error, undefined);
    return result.signature as `0x${string}`;
  };
  const sessionType = process.env.GRIDPLUS_QA_AGENT === "1" ? "agent" : "master";
  if (sessionType === "agent") {
    const configured = await page.evaluate(() => chrome.runtime.sendMessage({ type: "setAgentPassword", masterPassword: "walletchan-qa-password", agentPassword: "walletchan-gridplus-agent-password" }));
    assert.equal(configured.success, true);
    assert.equal((await page.evaluate(() => chrome.runtime.sendMessage({ type: "lockWallet" }))).success, true);
    assert.equal((await page.evaluate(() => chrome.runtime.sendMessage({ type: "unlockWallet", password: "walletchan-gridplus-agent-password" }))).success, true);
    assert.equal((await page.evaluate(() => chrome.runtime.sendMessage({ type: "getPasswordType" }))).passwordType, "agent");
    const pairing = await page.evaluate(() => chrome.runtime.sendMessage({ type: "gridPlusBegin", deviceId: "SD0001", opId: crypto.randomUUID() }));
    assert.equal(pairing.success, false, "Agent signing must not grant pairing authority");
  }
  const message = toHex("WalletChan GridPlus runtime acceptance");
  assert.equal((await recoverMessageAddress({ message: { raw: message }, signature: await sign("personal_sign", message) })).toLowerCase(), account.address.toLowerCase());
  const typedData = { domain: { name: "WalletChan QA", version: "1", chainId: 1 }, types: { Review: [{ name: "text", type: "string" }] }, primaryType: "Review", message: { text: "Full typed data acceptance" } } as const;
  assert.equal((await recoverTypedDataAddress({ ...typedData, signature: await sign("eth_signTypedData_v4", typedData) })).toLowerCase(), account.address.toLowerCase());
  let transactionHash: string | undefined;
  if (process.env.GRIDPLUS_QA_RPC) {
    const rpc = new URL(process.env.GRIDPLUS_QA_RPC);
    assert.ok(rpc.protocol === "http:" && rpc.hostname === "127.0.0.1", "Transaction QA only permits a disposable loopback chain");
    const localChain = createPublicClient({ transport: http(rpc.href) });
    assert.equal(await localChain.getChainId(), 31337);
    if (page.isClosed()) { page = await context.newPage(); await page.goto(`chrome-extension://${id}/index.html?route=add-gridplus`); }
    const added = await page.evaluate((rpcUrl) => chrome.runtime.sendMessage({ type: "addNetwork", chainName: "GridPlus QA", entry: {
      chainId: 31337, rpcUrl, isCustom: true, nativeCurrency: { name: "Test Ether", symbol: "ETH", decimals: 18 },
    } }), rpc.href);
    assert.equal(added.success, true);
    await dapp.evaluate(async () => (window as any).__walletQa.provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x7a69" }] }));
    await dapp.evaluate((address) => {
      const qa = (window as any).__walletQa;
      void qa.provider.request({ method: "eth_sendTransaction", params: [{ from: address, to: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8", value: "0x1", gas: "0x5208" }] })
        .then((hash: string) => { qa.transactionHash = hash; }).catch((error: Error) => { qa.transactionError = error.message; });
    }, account.address);
    let confirmation: typeof page | undefined;
    await expect.poll(async () => {
      for (const candidate of context.pages().filter((item) => item.url().startsWith(`chrome-extension://${id}/index.html`))) {
        if (await candidate.getByRole("button", { name: "Confirm", exact: true }).isVisible().catch(() => false)) { confirmation = candidate; break; }
      }
      return Boolean(confirmation);
    }, { timeout: 30_000 }).toBe(true);
    await expect(confirmation!.getByRole("button", { name: "Confirm", exact: true })).toBeEnabled({ timeout: 30_000 });
    await confirmation!.screenshot({ path: path.join(output, "transaction.png") });
    await confirmation!.getByRole("button", { name: "Confirm", exact: true }).click();
    await simulator.getByRole("button", { name: "Approve", exact: true }).click({ timeout: 30_000 });
    await dapp.waitForFunction(() => Boolean((window as any).__walletQa.transactionHash || (window as any).__walletQa.transactionError), undefined, { timeout: 45_000 });
    const result = await dapp.evaluate(() => ({ hash: (window as any).__walletQa.transactionHash, error: (window as any).__walletQa.transactionError }));
    assert.equal(result.error, undefined);
    const receipt = await localChain.waitForTransactionReceipt({ hash: result.hash });
    const transaction = await localChain.getTransaction({ hash: result.hash });
    assert.equal(receipt.status, "success");
    assert.equal(transaction.from.toLowerCase(), account.address.toLowerCase());
    assert.equal(transaction.to?.toLowerCase(), "0x70997970c51812dc3a010c7d01b50e0d17dc79c8");
    assert.equal(transaction.value, 1n);
    transactionHash = result.hash;
  }
  assert.equal(secretBroadcast, false);
  console.log(JSON.stringify({ signed: ["personal_sign", "eth_signTypedData_v4"], sessionType, freshOnboarding, transactionHash, success: true, address: account.address, hdPath: account.hdPath, secretBroadcast: false, screenshots: output }));
} catch (error) {
  if (error === aborted) { console.log(JSON.stringify({ success: true, abortedOnboarding: true, noPersistedCredentials: true, oldTicketRejected: true })); } else {
  await page?.screenshot({ path: path.join(output, "failure.png") }).catch(() => undefined);
  throw error;
  }
} finally { dappServer.server.close(); await context.close(); await rm(profile, { recursive: true, force: true }); }
