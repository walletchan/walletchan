/** Run against the built extension in an offline, disposable Chromium profile. */
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium, expect } from "@playwright/test";

const build = fileURLToPath(new URL("../build", import.meta.url));
const context = await chromium.launchPersistentContext("", {
  channel: "chromium",
  headless: true,
  args: [
    "--host-resolver-rules=MAP * ~NOTFOUND",
    `--disable-extensions-except=${build}`,
    `--load-extension=${build}`,
  ],
});

try {
  await context.route(/^https?:/, route => route.abort());
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2", ctap2Version: "ctap2_1", transport: "internal",
      hasResidentKey: true, hasUserVerification: true, isUserVerified: true,
      hasPrf: true, automaticPresenceSimulation: false,
    },
  });
  await page.addInitScript(() => {
    const ready = new Promise<void>(resolve => {
      window.addEventListener("support-ready", () => resolve(), { once: true });
    });
    const platform = PublicKeyCredential;
    const check = platform.isUserVerifyingPlatformAuthenticatorAvailable.bind(platform);
    platform.isUserVerifyingPlatformAuthenticatorAvailable = async () => {
      await ready;
      return check();
    };
  });
  await page.goto(new URL("/onboarding.html", worker.url()).href);
  await page.getByRole("button", { name: "Create new wallet" }).click();
  for (const tab of context.pages()) if (tab !== page) await tab.close();
  await page.bringToFront();
  const password = page.getByLabel("Password", { exact: true });
  const confirmation = page.getByLabel("Confirm password");
  for (const field of [password, confirmation]) await field.fill("synthetic-onboarding-qa");

  const checking = page.getByRole("button", { name: /Checking biometric support/ });
  await expect(checking).toBeDisabled();
  await confirmation.press("Enter");
  await expect(password).toBeEditable();
  await page.evaluate(() => window.dispatchEvent(new Event("support-ready")));
  const toggle = page.getByLabel("Enable biometric unlock");
  await expect(toggle).toBeChecked();
  await expect(page.getByRole("button", { name: "Create wallet" })).toBeEnabled();
  await confirmation.press("Enter");

  await expect(page.getByRole("button", { name: /Setting up biometric unlock/ })).toBeDisabled();
  for (const field of [password, confirmation, toggle, page.getByLabel("Show password")]) {
    await expect(field).toBeDisabled();
  }
  await cdp.send("WebAuthn.setAutomaticPresenceSimulation", { authenticatorId, enabled: true });
  await page.getByRole("heading", { name: "Your wallet is ready" }).waitFor();
  const status = await page.evaluate(() => chrome.runtime.sendMessage({ type: "getPasskeyUnlockStatus" }));
  assert.equal(status.configured, true);
  assert.equal(status.mnemonicCapable, true);
} finally {
  await context.close();
}
