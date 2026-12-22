import assert from "node:assert/strict";
import path from "node:path";
import { chromium, type Page, type Frame } from "@playwright/test";
import {
  completeOnboarding,
  getOnboardingPage,
  waitForExtensionWorker,
} from "./extension-runtime-qa-support";

const build = path.resolve("build");
const context = await chromium.launchPersistentContext("", {
  channel: "chromium",
  headless: true,
  viewport: { width: 680, height: 680 },
  args: [`--disable-extensions-except=${build}`, `--load-extension=${build}`],
});
const offlineKubo = process.env.EXTENSION_QA_OFFLINE_KUBO === "1";
const gatewayRequests: string[] = [];
context.on("request", (r) => {
  const host = new URL(r.url()).hostname;
  if (offlineKubo && host === "bafkqaaa.ipfs.localhost") return;
  if (
    /(^|\.)(wei\.limo|wei\.domains|gwei\.domains|w3eth\.io|localhost|127\.0\.0\.1)$/.test(
      host,
    )
  )
    gatewayRequests.push(r.url());
});
context.on("page", (p) => {
  p.on("pageerror", (e) => console.log("page error", e.message.slice(0, 180)));
  p.on("console", (m) => {
    if (m.type() === "error") console.log("console", m.text().slice(0, 160));
  });
});
try {
  setTimeout(() => void context.close(), 100_000).unref();
  const worker = await waitForExtensionWorker(context);
  const id = new URL(worker.url()).host;
  const helper = await getOnboardingPage(context, id);
  const wallet = process.env.EXTENSION_QA_WALLETS ?? "privateKey";
  if (wallet !== "privateKey" && wallet !== "seedPhrase" && wallet !== "bankr")
    throw new Error("Unsupported QA account");
  await completeOnboarding(helper, wallet);
  await helper.evaluate(async (rpc) => {
    await chrome.runtime.sendMessage({ type: "ensureNetworksInfo" });
    const { networksInfo } = await chrome.storage.sync.get("networksInfo");
    if (rpc) networksInfo.Ethereum.rpcUrl = rpc;
    await chrome.storage.sync.set({
      sidePanelMode: false,
      chainName: "Ethereum",
      networksInfo,
    });
  }, process.env.EXTENSION_QA_RPC);
  if (offlineKubo) {
    await worker.evaluate(() =>
      chrome.storage.local.set({
        ensBrowsing: {
          enabled: true,
          useLocalGateway: true,
          pinOnchainHtml: true,
        },
      }),
    );
  }
  const inspect = async (page: Page) => {
    try {
      await page.waitForURL(/(?:viewer|ens-error)\.html/, { timeout: 25000 });
      assert.equal(new URL(page.url()).pathname, "/viewer.html");
      await page.locator("iframe").waitFor({ timeout: 16000 });
      const bar = page.locator("#walletchan-ens-banner");
      await bar.waitFor({ timeout: 5000 });
      const bounds = await bar.boundingBox();
      const content = await page.locator("iframe").boundingBox();
      assert.ok(bounds && content);
      assert.equal(bounds.y, 0);
      assert.equal(content.y, bounds.height);
      assert.equal(content.y + content.height, page.viewportSize()!.height);
      const frame = page.frames()[1];
      await frame.waitForFunction(
        () => !!(window as any).ethereum && document.body?.innerText.length > 5,
        undefined,
        { timeout: 10000 },
      );
      const status = await frame.evaluate(() => ({
        title: document.title,
        origin: window.origin,
        extension: !!window.chrome?.runtime?.id,
      }));
      console.log(page.url(), status.title);
      assert.equal(status.origin, "null");
      assert.equal(status.extension, false);
      return frame;
    } catch (e) {
      for (const f of page.frames())
        console.log(
          f.url(),
          (
            await f
              .locator("body")
              .innerText({ timeout: 1000 })
              .catch(() => "")
          ).slice(0, 450),
        );
      throw e;
    }
  };
  const open = async (name: string) => {
    const page = await context.newPage();
    await page.goto("http://" + name + "/").catch(() => {});
    return { page, frame: await inspect(page) };
  };
  const accounts = (frame: Frame): Promise<string[]> =>
    frame.evaluate(() =>
      (window as any).ethereum.request({ method: "eth_accounts" }),
    );
  const connect = async (frame: Frame, name: string) => {
    await frame.page().bringToFront();
    const popup = context.waitForEvent("page", { timeout: 15000 });
    await frame
      .getByRole("button", { name: /^connect$/i })
      .first()
      .click();
    if (name === "poidh.wei")
      await frame
        .getByRole("button", { name: "WalletChan", exact: true })
        .click();
    const p = await popup;
    await p
      .getByRole("heading", { name: "Connect site", exact: true })
      .waitFor({ timeout: 12000 });
    const text = await p.locator("body").innerText();
    console.log("Connect approval", name);
    assert.ok(text.includes(name));
    await p.getByRole("button", { name: /^Connect(?: anyway)?$/ }).click();
    await frame.waitForFunction(() => (window as any).ethereum.selectedAddress);
    const result = await accounts(frame);
    assert.ok(
      Array.isArray(result) && result.length === 1,
      JSON.stringify(result),
    );
    if (!p.isClosed()) await p.close();
    return result;
  };
  const b = await open("ethereumrock.gwei");
  const a = await open("poidh.wei");
  assert.deepEqual(await accounts(a.frame), []);
  assert.deepEqual(await accounts(b.frame), []);
  const grant = await connect(a.frame, "poidh.wei");
  assert.deepEqual(await accounts(a.frame), grant);
  assert.deepEqual(await accounts(b.frame), []);
  const block = await a.frame.evaluate(() =>
    (window as any).ethereum.request({ method: "eth_blockNumber" }),
  );
  assert.match(block, /^0x[0-9a-f]+$/i);
  const denied = await b.frame.evaluate(
    (address) =>
      (window as any).ethereum
        .request({
          method: "personal_sign",
          params: ["0x5743", address],
        })
        .catch((error: { code: number }) => error.code),
    grant[0],
  );
  assert.equal(denied, 4100);
  await a.page.reload();
  a.frame = await inspect(a.page);
  assert.deepEqual(await accounts(a.frame), grant);
  assert.deepEqual(await connect(b.frame, "ethereumrock.gwei"), grant);
  const keys = async () =>
    worker.evaluate(async () =>
      Object.keys(
        (await chrome.storage.local.get("dappPermissions")).dappPermissions,
      ).sort(),
    );
  assert.deepEqual(await keys(), [
    "onchain://ethereumrock.gwei",
    "onchain://poidh.wei",
  ]);
  const browser = await context.newPage();
  await browser.goto("chrome-extension://" + id + "/browse.html");
  assert.deepEqual(
    await browser.evaluate(() =>
      chrome.runtime.sendMessage({
        type: "ens-revoke-connected-dapp",
        origin: "onchain://poidh.wei",
      }),
    ),
    { ok: true, revoked: true },
  );
  assert.deepEqual(await accounts(a.frame), []);
  assert.deepEqual(await accounts(b.frame), grant);
  assert.deepEqual(await keys(), ["onchain://ethereumrock.gwei"]);
  await a.frame.waitForFunction(
    () => (window as any).ethereum.selectedAddress === null,
  );
  const stale = context.waitForEvent("page", { timeout: 12000 });
  await a.frame.evaluate(() => {
    void (window as any).ethereum.request({ method: "eth_requestAccounts" });
  });
  const review = await stale;
  const approve = review.getByRole("button", { name: /^Connect(?: anyway)?$/ });
  await approve.waitFor();
  await a.page.reload();
  a.frame = await inspect(a.page);
  await approve.click();
  await browser.waitForFunction(
    async () =>
      !(await chrome.storage.local.get("pendingDappConnectionRequests"))
        .pendingDappConnectionRequests?.length,
  );
  assert.deepEqual(await accounts(a.frame), []);
  assert.deepEqual(await keys(), ["onchain://ethereumrock.gwei"]);
  if (!review.isClosed()) await review.close();
  const signature = context.waitForEvent("page", { timeout: 12000 });
  await b.frame.evaluate((address) => {
    (window as any).signatureResult = (window as any).ethereum
      .request({
        method: "personal_sign",
        params: ["0x57616c6c65744368616e205141", address],
      })
      .catch((error: { code: number }) => error.code);
  }, grant[0]);
  const prompt = await signature;
  const reject = prompt.getByRole("button", { name: "Reject", exact: true });
  await reject.waitFor();
  assert.match(await prompt.locator("body").innerText(), /ethereumrock\.gwei/);
  await reject.click();
  assert.equal(
    await b.frame.evaluate(() => (window as any).signatureResult),
    4001,
  );
  if (offlineKubo) {
    const settings = await worker.evaluate(
      async () => (await chrome.storage.local.get("ensBrowsing")).ensBrowsing,
    );
    assert.equal(settings.useLocalGateway && settings.pinOnchainHtml, true);
  }
  assert.deepEqual(gatewayRequests, []);
  console.log(
    "PASS",
    wallet,
    "live sites, RPC read, grant isolation, stale approval, revocation, signature rejection, no gateway",
  );
} finally {
  await context.close();
}
