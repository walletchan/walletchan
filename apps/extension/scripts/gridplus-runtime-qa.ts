/** Local simulator acceptance. Use --custom-relay on a normal build or use a simulator build. */
import { exerciseGridPlusRecovery } from "./gridplus-recovery-qa";
import assert from "node:assert/strict";
import { encodeBatchCalls } from "../src/chrome/batch/batchTxEncoding";
import { compileGridPlusFixtures } from "./gridplus-fixtures";
import { SOURCIFY_BASE, WALLETCHAN_SITE_HOST } from "../src/constants/externalUrls";
import { encodeFunctionData } from "viem";
import { EIP_7702_DEFAULT_DELEGATE } from "../src/constants/chainRegistry";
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
  args: [`--host-resolver-rules=MAP ${WALLETCHAN_SITE_HOST} ~NOTFOUND`, `--disable-extensions-except=${build}`, `--load-extension=${build}`],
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
  const setup = simulator.getByRole("button", { name: "Setup", exact: true });
  await expect.poll(async () => {
    if (await generate.isVisible()) return true;
    if (await setup.isVisible()) await setup.click({ timeout: 2000 }).catch(() => {});
    return false;
  }, { timeout: 30_000 }).toBe(true);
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
    await page.getByText(/^GridPlus$/i).click();
  } else {
    await completeOnboarding(onboarding, "privateKey");
    page = await context.newPage();
    await page.goto(`chrome-extension://${id}/index.html?route=add-gridplus`);
  }
  page.on("pageerror", (error) => console.error("Page:", error.message));
  await page.locator("#gridplus-device").waitFor({ timeout: 30_000 });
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
  await page.locator("#gridplus-device").fill(process.env.GRIDPLUS_QA_DEVICE || "SD0001");
  if (process.argv.includes("--custom-relay")) {
    await page.getByText("Advanced", { exact: true }).click();
    await page.getByLabel("Relay URL").fill("http://127.0.0.1:9003/");
    await page.screenshot({ path: path.join(output, "custom-relay.png") });
  }
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await expect.poll(async () => await page.locator("#gridplus-code").isVisible() || await page.getByRole("button", { name: freshOnboarding ? "Continue" : "Add 1 account", exact: true }).isVisible(), { timeout: 45_000 }).toBe(true);
  if (await page.locator("#gridplus-code").isVisible()) {
    await page.locator("#gridplus-code").fill(process.env.GRIDPLUS_QA_PAIRING_CODE || "12345678");
    await page.getByRole("button", { name: /^Pair Gridplus$/i }).click();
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
  assert.ok(Object.values(record.records).every((row: any) => row.encryptedCredential?.salt === "" && !row.privateKey && !row.stateData && !row.relayUrl));
  const dapp = await context.newPage();
  await dapp.goto(dappServer.origin);
  await connectQaDapp(dapp, id, "__walletQa");
  const sign = async (method: string, payload: unknown, screenshot = method) => {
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
    await confirmation!.screenshot({ path: path.join(output, `${screenshot}.png`) });
    if (process.argv.includes("--reconnect") && method === "personal_sign") {
      await exerciseGridPlusRecovery(simulator, confirmation!, worker, dapp, output, "Sign");
    }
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
    // The dapp receives its response before the approval popup finishes closing.
    await expect.poll(async () => confirmation!.isClosed() || !await signButton.isVisible().catch(() => false), { timeout: 15_000 }).toBe(true);
    return result.signature as `0x${string}`;
  };
  const sessionType = process.env.GRIDPLUS_QA_AGENT === "1" ? "agent" : "master";
  if (sessionType === "agent") {
    page = await context.newPage();
    await page.goto(`chrome-extension://${id}/index.html?route=add-gridplus`);
    const configured = await page.evaluate(() => chrome.runtime.sendMessage({ type: "setAgentPassword", masterPassword: "walletchan-qa-password", agentPassword: "walletchan-gridplus-agent-password" }));
    assert.equal(configured.success, true);
    assert.equal((await page.evaluate(() => chrome.runtime.sendMessage({ type: "lockWallet" }))).success, true);
    assert.equal((await page.evaluate(() => chrome.runtime.sendMessage({ type: "unlockWallet", password: "walletchan-gridplus-agent-password" }))).success, true);
    assert.equal((await page.evaluate(() => chrome.runtime.sendMessage({ type: "getPasswordType" }))).passwordType, "agent");
    const pairing = await page.evaluate(() => chrome.runtime.sendMessage({ type: "gridPlusBegin", deviceId: "SD0001", opId: crypto.randomUUID() }));
    assert.equal(pairing.success, false, "Agent signing must not grant pairing authority");
    await page.close();
  }
  const message = toHex("WalletChan GridPlus runtime acceptance");
  assert.equal((await recoverMessageAddress({ message: { raw: message }, signature: await sign("personal_sign", message) })).toLowerCase(), account.address.toLowerCase());
  const typedData = { domain: { name: "WalletChan QA", version: "1", chainId: 1 }, types: { Review: [{ name: "text", type: "string" }] }, primaryType: "Review", message: { text: "Full typed data acceptance" } } as const;
  assert.equal((await recoverTypedDataAddress({ ...typedData, signature: await sign("eth_signTypedData_v4", typedData) })).toLowerCase(), account.address.toLowerCase());
  // Exceed the firmware message frames so the SDK must use its EIP-712 prehash path.
  const oversized = { ...typedData, message: { text: "a".repeat(6_000) } };
  const signature = await sign("eth_signTypedData_v4", oversized, "eip712-prehash");
  assert.equal((await recoverTypedDataAddress({ ...oversized, signature })).toLowerCase(), account.address.toLowerCase());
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
    const raw = process.env.GRIDPLUS_QA_RAW === "1";
    const nested = process.env.GRIDPLUS_QA_NESTED === "1";
    const recipient = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
    const token = "0x2222222222222222222222222222222222222222";
    const fixtures = nested || process.env.GRIDPLUS_QA_7702 === "1" ? await compileGridPlusFixtures() : undefined;
    let data = raw ? "0x12345678" : "0x";
    if (nested) {
      const { abi, code } = fixtures!.Token;
      await localChain.request({ method: "anvil_setCode" as never, params: [token, code] as never });
      // Supply the local fixture's ABI only for this disposable chain and target.
      await worker.evaluate(({ abi, endpoint }) => {
        const original = globalThis.fetch;
        globalThis.fetch = (input, init) => {
          const url = input instanceof Request ? input.url : String(input);
          if (url.split("?")[0].toLowerCase() === endpoint.toLowerCase()) return Promise.resolve(Response.json({ abi }));
          return original(input, init);
        };
      }, { abi, endpoint: SOURCIFY_BASE + "/31337/" + token });
      data = encodeFunctionData({ abi, functionName: "multicall", args: [[
        encodeFunctionData({ abi, functionName: "multicall", args: [[
          encodeFunctionData({ abi, functionName: "mint" }),
        ]] }),
        encodeFunctionData({ abi, functionName: "transfer", args: [recipient, 37n] }),
      ]] });
    }
    const prior = nested ? await localChain.readContract({ address: token, abi: fixtures!.Token.abi,
      functionName: "balanceOf", args: [recipient] }) as bigint : 0n;
    let request = { from: account.address, to: nested ? token : recipient, value: nested ? "0x0" : "0x1",
      data, gas: nested ? "0x493e0" : raw ? "0x7530" : "0x5208" };
    const attempt = async (mode: "cancel" | "reject" | "stale" | "approve") => {
      await dapp.evaluate((transaction) => {
        const qa = (window as any).__walletQa;
        delete qa.transactionHash; delete qa.transactionError;
        void qa.provider.request({ method: "eth_sendTransaction", params: [transaction] })
          .then((hash: string) => { qa.transactionHash = hash; }).catch((error: Error) => { qa.transactionError = error.message; });
      }, request);
      let confirmation: typeof page | undefined;
      await expect.poll(async () => {
        for (const candidate of context.pages().filter((item) => item.url().startsWith(`chrome-extension://${id}/index.html`))) {
          if (await candidate.getByRole("button", { name: "Confirm", exact: true }).isVisible().catch(() => false)) { confirmation = candidate; break; }
        }
        return Boolean(confirmation);
      }, { timeout: 30_000 }).toBe(true);
      await expect(confirmation!.getByRole("button", { name: "Confirm", exact: true })).toBeEnabled({ timeout: 30_000 });
      if (nested && request.to === account.address) {
        // Wait for the 3 wei outflow so a fast click during loading cannot pass this test.
        await expect(confirmation!.getByText("−<0.000001", { exact: true })).toBeVisible({ timeout: 30_000 });
      }
      await confirmation!.screenshot({ path: path.join(output, "transaction.png") });
      await expect(confirmation!.getByText(/Your Lattice1 may show raw data/)).toHaveCount(0);
      if (mode === "cancel") {
        await confirmation!.getByRole("button", { name: "Reject", exact: true }).click();
      } else {
        if (process.argv.includes("--reconnect") && mode === "approve") {
          await exerciseGridPlusRecovery(simulator, confirmation!, worker, dapp, output, "Confirm");
        }
        await confirmation!.getByRole("button", { name: "Confirm", exact: true }).click();
        if (nested && request.to === account.address) {
          await expect(confirmation!.getByRole("button", { name: "Proceed anyway" })).toHaveCount(0);
        }
      }
      const approve = simulator.getByRole("button", { name: "Approve", exact: true });
      if (mode === "stale") {
        await approve.waitFor({ timeout: 30_000 });
        const nonce = await localChain.getTransactionCount({ address: account.address });
        await localChain.request({ method: "anvil_setNonce" as never, params: [account.address, toHex(nonce + 1)] as never });
      }
      if (mode === "reject") await simulator.getByRole("button", { name: "Reject", exact: true }).click({ timeout: 30_000 });
      else if (mode !== "cancel") await approve.click({ timeout: 30_000 });
      if (mode !== "approve" && mode !== "cancel") {
        // Pre-broadcast errors leave the original dapp request available for review.
        const notice = confirmation!.getByRole("alert").filter({ hasNotText: "Asset preview unavailable" });
        const reason = mode === "stale" ? /nonce changed/i : /reject|denied|declined|cancel|refused|gridplus request failed/i;
        await expect(notice.filter({ hasText: reason }).first()).toBeVisible({ timeout: 20_000 }).catch(async error => { console.error("Review notice", await notice.allTextContents()); throw error; });
        assert.equal(await dapp.evaluate(() => (window as any).__walletQa.transactionHash), undefined);
        await confirmation!.getByRole("button", { name: "Reject", exact: true }).click();
      }
      await dapp.waitForFunction(() => Boolean((window as any).__walletQa.transactionHash || (window as any).__walletQa.transactionError), undefined, { timeout: 45_000 });
      return dapp.evaluate(() => ({ hash: (window as any).__walletQa.transactionHash, error: (window as any).__walletQa.transactionError }));
    };
    if (process.env.GRIDPLUS_QA_FAILURES === "1") {
      assert.ok(raw || nested, "Failure scenarios require a calldata fixture");
      for (const mode of ["cancel", "reject", "stale"] as const) {
        const height = await localChain.getBlockNumber({ cacheTime: 0 });
        const failure = await attempt(mode);
        assert.equal(failure.hash, undefined);
        assert.ok(failure.error);
        assert.equal(await localChain.getBlockNumber({ cacheTime: 0 }), height);
        console.log("Verified no submission", mode, failure.error);
      }
    }
    const result = await attempt("approve");
    assert.equal(result.error, undefined);
    const receipt = await localChain.waitForTransactionReceipt({ hash: result.hash });
    const transaction = await localChain.getTransaction({ hash: result.hash });
    assert.equal(receipt.status, "success");
    assert.equal(transaction.from.toLowerCase(), account.address.toLowerCase());
    assert.equal(transaction.to?.toLowerCase(), request.to.toLowerCase());
    assert.equal(transaction.value, BigInt(request.value));
    assert.equal(transaction.input, data);
    if (nested) assert.equal(await localChain.readContract({ address: token, abi: fixtures!.Token.abi,
      functionName: "balanceOf", args: [recipient] }), prior + 37n);
    transactionHash = result.hash;
    if (process.env.GRIDPLUS_QA_7702 === "1") {
      const custom = "0x1111111111111111111111111111111111111111";
      await localChain.request({ method: "anvil_setCode" as never, params: [custom, fixtures!.Atomic.code] as never });
      const wallet = await context.newPage();
      await wallet.goto(`chrome-extension://${id}/index.html`);
      const initiate = (targetDelegate?: string) => wallet.evaluate(({ accountId, targetDelegate }) =>
        chrome.runtime.sendMessage({ type: targetDelegate ? "initiateSetDelegation" : "initiateRevokeDelegation",
          targetDelegate, accountId, chainId: 31337 }), { accountId: account.id, targetDelegate });
      if (sessionType === "agent") assert.equal((await initiate(custom)).success, false);
      const targets = sessionType === "agent" ? [EIP_7702_DEFAULT_DELEGATE, undefined] :
        [EIP_7702_DEFAULT_DELEGATE, custom, undefined];
      for (const target of targets) {
        const queued = await initiate(target);
        assert.equal(queued.success, true, queued.error);
        await wallet.reload();
        const confirm = wallet.getByRole("button", { name: "Confirm", exact: true });
        await expect(confirm).toBeEnabled({ timeout: 20_000 });
        await wallet.screenshot({ path: path.join(output, target ? "set-" + target + ".png" : "revoke.png") });
        await confirm.click();
        const approve = simulator.getByRole("button", { name: "Approve", exact: true });
        for (let i = 0; i < 2; i++) {
          await approve.click({ timeout: 25_000 });
          await expect(approve).toBeHidden({ timeout: 10_000 });
        }
        await expect.poll(async () => (await localChain.getCode({ address: account.address }))?.toLowerCase() ?? "0x",
          { timeout: 20_000 }).toBe(target ? "0xef0100" + target.slice(2).toLowerCase() : "0x");
        const block = await localChain.getBlock({ includeTransactions: true });
        const outer = block.transactions.at(-1)!;
        assert.equal(outer.type, "eip7702");
        assert.equal(outer.from.toLowerCase(), account.address.toLowerCase());
        assert.equal((await localChain.getTransactionReceipt({ hash: outer.hash })).status, "success");
        console.log("Verified delegation", target ?? "revoke");
        if (nested && target === custom) {
          const batch = encodeBatchCalls([
            { to: recipient, value: "0x3", data: "0x" },
            { to: token, value: "0x0", data: data as `0x${string}` },
          ], account.address);
          request = { ...request, to: account.address, data: batch.data, gas: "0x7a120" };
          const balance = await localChain.getBalance({ address: recipient });
          const execution = await attempt("approve");
          assert.equal(execution.error, undefined);
          assert.equal((await localChain.waitForTransactionReceipt({ hash: execution.hash })).status, "success");
          const signed = await localChain.getTransaction({ hash: execution.hash });
          assert.equal(signed.input, batch.data);
          assert.equal(signed.value, 0n);
          assert.equal(signed.from.toLowerCase(), account.address.toLowerCase());
          assert.equal(signed.to?.toLowerCase(), account.address.toLowerCase());
          assert.equal(await localChain.getBalance({ address: recipient }), balance + 3n);
          assert.equal(await localChain.readContract({ address: token, abi: fixtures!.Token.abi,
            functionName: "balanceOf", args: [recipient] }), prior + 74n);
          console.log("Verified ERC-7821 receipt, self-call, native and token deltas");
        }
      }
    }
  }
  assert.equal(secretBroadcast, false);
  console.log(JSON.stringify({ signed: ["personal_sign", "eth_signTypedData_v4"], sessionType, freshOnboarding, transactionHash, success: true, address: account.address, hdPath: account.hdPath, secretBroadcast: false, screenshots: output }));
} catch (error) {
  if (error === aborted) { console.log(JSON.stringify({ success: true, abortedOnboarding: true, noPersistedCredentials: true, oldTicketRejected: true })); } else {
  await page?.screenshot({ path: path.join(output, "failure.png") }).catch(() => undefined);
  throw error;
  }
} finally { dappServer.server.close(); await context.close(); await rm(profile, { recursive: true, force: true }); }
