/** Run against a built extension with synthetic accounts and a second, passive onboarding tab. */
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Page } from "@playwright/test";
import { completeOnboarding, getOnboardingPage, waitForExtensionWorker } from "./extension-runtime-qa-support";

const build = fileURLToPath(new URL("../build", import.meta.url));
for (const kind of ["privateKey", "seedImport", "seedPhrase", "bankr"] as const) {
  const profile = await mkdtemp(path.join(tmpdir(), "walletchan-private-import-"));
  const context = await chromium.launchPersistentContext(profile, {
    channel: "chromium", headless: true,
    args: ["--host-resolver-rules=MAP * ~NOTFOUND", `--disable-extensions-except=${build}`, `--load-extension=${build}`],
  });
  try {
    const worker = await waitForExtensionWorker(context);
    const id = new URL(worker.url()).host;
    const page = await getOnboardingPage(context, id);
    const other = await context.newPage();
    await other.goto(page.url());
    await other.getByRole("button", { name: "Create new wallet" }).waitFor();
    await observe(other);
    await page.bringToFront();
    if (kind === "seedImport") {
      await page.getByRole("button", { name: "Import or connect existing account" }).click();
      await page.getByRole("button", { name: "Seed Phrase", exact: true }).click();
      await page.getByPlaceholder("Enter your 12-word seed phrase separated by spaces").fill("test test test test test test test test test test test junk");
      await page.getByRole("button", { name: "Continue", exact: true }).click();
      await page.getByRole("button", { name: "Import 1 account", exact: true }).click();
      await page.getByLabel("Password", { exact: true }).fill("walletchan-qa-password");
      await page.getByLabel("Confirm password").fill("walletchan-qa-password");
      await page.getByRole("button", { name: "Create wallet", exact: true }).click();
      await page.getByRole("heading", { name: "Your wallet is ready" }).waitFor({ timeout: 40_000 });
    } else {
      await completeOnboarding(page, kind);
    }
    const stats = await other.evaluate(() => (window as any).privateImportStats);
    assert.equal(stats.exposed, false, kind);
    assert.ok(stats.handshakes >= (kind === "seedImport" ? 3 : kind === "seedPhrase" ? 1 : 2), kind);
    const accounts = await page.evaluate(() => chrome.runtime.sendMessage({ type: "getAccounts" }));
    assert.equal(accounts.length, 1);
    console.log(kind, stats);
    if (kind === "privateKey") {
      await page.goto(`chrome-extension://${id}/index.html`);
      await page.getByRole("button", { name: "Choose account" }).click();
      const observer = await context.newPage();
      await observer.goto(`chrome-extension://${id}/index.html`);
      await observe(observer);
      await page.bringToFront();
      const add = page.getByRole("button", { name: "Add account", exact: true });
      await add.first().click();
      await page.getByRole("button", { name: "Private key", exact: true }).click();
      await page.getByPlaceholder("0x...", { exact: true }).fill(`0x${"22".repeat(32)}`);
      await add.click();
      await page.waitForFunction(async () => (await chrome.runtime.sendMessage({ type: "getAccounts" })).length === 2);
      const after = await observer.evaluate(() => (window as any).privateImportStats);
      assert.equal(after.exposed, false);
      assert.ok(after.handshakes > 0);
      console.log("second private key", after);
    }
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true });
  }
}

async function observe(tab: Page) {
  await tab.evaluate(() => {
    const stats = { handshakes: 0, exposed: false };
    Object.assign(window, { privateImportStats: stats });
    chrome.runtime.onMessage.addListener((message) => {
      if (message.type === "walletchan-private-account") stats.handshakes++;
      // Do not retain any values, even for disposable accounts.
      if (Object.keys(message).some(key =>
        ["privateKey", "credential", "password", "apiKey", "mnemonic", "code"].includes(key))) stats.exposed = true;
    });
  });
}
