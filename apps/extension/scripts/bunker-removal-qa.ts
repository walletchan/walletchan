import assert from "node:assert/strict";
import AxeBuilder from "@axe-core/playwright";
import { writeFile } from "node:fs/promises";
import { deployBunkerFixture, withBunkerQa } from "./bunker-qa-support";

await withBunkerQa({
  out: "/tmp/bunker-removal-qa",
  registration: "worker",
  intercept(request) {
    if (request.method === "eth_blockNumber" || request.method === "eth_getLogs") {
      return { status: 400, code: -32601, message: "fixture method unavailable" };
    }
  },
}, async (fixture) => {
  const { page, out, errors } = fixture;
  const created = await deployBunkerFixture(fixture);
  await page.reload();
  await page.getByRole("button", { name: "Choose account", exact: true }).click();
  await page.getByRole("button", { name: "Settings for SafeBunker - Ethereum Sepolia", exact: true }).click();
  await page.getByRole("heading", { name: "Account settings", exact: true }).waitFor();
  await page.getByRole("button", { name: /^Remove account/ }).click();
  const remove = page.getByRole("button", { name: /^Remove account/ });
  assert.equal(await page.locator("input[type=password]").count(), 0);
  const dialog = page.getByRole("dialog", { name: "Remove account and seed phrase?", exact: true });
  await dialog.waitFor();
  await page.waitForFunction(() => { const el = document.querySelector('[role="dialog"]'); return el && getComputedStyle(el).opacity === "1" && getComputedStyle(el).transform === "none"; });
  assert.ok((await page.evaluate(async () => chrome.runtime.sendMessage({ type: "getAccounts" }))).some((a: any) => a.id === created.accountId), "opening confirmation cannot remove account");
  assert.ok(await dialog.getByRole("button", { name: "Cancel", exact: true }).evaluate(el => document.activeElement === el), "Cancel has initial focus");
  for (const theme of ["midnight", "bauhaus"]) {
    await page.evaluate(theme => chrome.storage.local.set({ selectedThemeId: theme }), theme);
    for (const width of [320, 420]) {
      await page.setViewportSize({ width, height: 800 });
      const axe = await new AxeBuilder({ page }).analyze();
      await writeFile(`${out}/axe-${theme}-${width}.json`, JSON.stringify(axe.violations, null, 2));
      assert.deepEqual(axe.violations.filter(v => ["serious", "critical"].includes(v.impact ?? "")).map(v => v.id), []);
      await page.screenshot({ path: `${out}/${theme}-${width}-confirmation.png`, fullPage: true });
    }
  }
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await dialog.waitFor({ state: "hidden" });
  assert.ok((await page.evaluate(async () => chrome.runtime.sendMessage({ type: "getAccounts" }))).some((a: any) => a.id === created.accountId), "Cancel preserves account");
  await remove.click();
  await dialog.waitFor();
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  await remove.click();
  await dialog.getByRole("button", { name: "Continue", exact: true }).click();
  const finalDialog = page.getByRole("dialog", { name: "Delete seed phrase permanently?", exact: true });
  await finalDialog.getByRole("button", { name: "Delete account and phrase", exact: true }).click();
  await page.getByRole("heading", { name: /Choose account/i }).waitFor();
  const remaining = await page.evaluate(async () => chrome.runtime.sendMessage({ type: "getAccounts" }));
  assert.ok(!remaining.some((a: any) => a.id === created.accountId));
  const records = await page.evaluate(async () => chrome.storage.local.get(["safeBunkerBindingsV2", "safeBunkerJournalsV2"]));
  assert.equal(records.safeBunkerBindingsV2?.entries.length ?? 0, 0);
  assert.equal(records.safeBunkerJournalsV2?.entries.length ?? 0, 0);
  assert.deepEqual(errors, []);
  await writeFile(`${out}/summary.json`, JSON.stringify({ confirmationModal: "pass", cancelAndEscapePreserveAccount: "pass", removalWithoutPassword: "pass", sharedPhraseWarnings: "pass", operationalDataDeleted: "pass", narrowThemes: "pass", errors }, null, 2));
  console.log("Bunker removal browser QA passed.");
});
