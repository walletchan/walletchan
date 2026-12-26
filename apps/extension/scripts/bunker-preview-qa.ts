import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { deployBunkerFixture, withBunkerQa } from "./bunker-qa-support";

await withBunkerQa({
  out: "/tmp/bunker-preview-qa",
  registration: "manager",
}, async (fixture) => {
  const { page, client, out, errors } = fixture;
  const created = await deployBunkerFixture(fixture);
  await page.evaluate(async accountId => chrome.runtime.sendMessage({ type: "setActiveAccount", accountId }), created.accountId);
  await page.reload();
  page.setDefaultTimeout(15000);
  // Only the optional renderer asset preview is unavailable. Real fee review,
  // exact signed preflight and onchain execution continue through the worker.
  await page.addInitScript(() => {
    const send = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = ((message: any, ...args: any[]) => {
      if (message?.type === "simulateSafeAssetChanges") {
        const unavailable = { txSuccess: true, nativeChange: null, tokenChanges: [], approvalChanges: [], residualApprovals: [], approvalDetectionIncomplete: true, simulationFailed: true, simulationError: "Synthetic preview unavailable", metadataComplete: true };
        const callback = args.find(arg => typeof arg === "function");
        if (callback) { queueMicrotask(() => callback(unavailable)); return; }
        return Promise.resolve(unavailable);
      }
      return (send as any)(message, ...args);
    }) as typeof chrome.runtime.sendMessage;
  });
  await page.reload();
  const queued = await page.evaluate(accountId => chrome.runtime.sendMessage({ type: "createSafeBunkerRequest", id: "preview-unavailable", accountId, chainId: 11155111,
    calls: [{ to: "0x3333333333333333333333333333333333333333", value: "0", data: "0x", operation: 0 }] }), created.accountId);
  assert.ok(queued.success);
  await page.getByRole("heading", { name: "Transaction request", exact: true }).waitFor();
  await page.getByRole("button", { name: "Choose gas payer", exact: true }).click();
  await page.getByRole("menuitem").filter({ hasText: /0xf39/i }).click();
  const warning = page.getByText("Asset change simulation unavailable. Onchain transfers may still occur.", { exact: true });
  const confirm = page.getByRole("button", { name: "Confirm", exact: true });
  await warning.waitFor();
  await page.waitForFunction(() => Array.from(document.querySelectorAll("button")).some(button => button.textContent === "Confirm" && !button.disabled));
  assert.equal(await page.getByRole("checkbox", { name: /asset preview/i }).count(), 0);
  for (const theme of ["midnight", "bauhaus"]) {
    await page.evaluate(theme => chrome.storage.local.set({ selectedThemeId: theme }), theme);
    await page.reload();
    await warning.waitFor();
    await page.waitForFunction(() => Array.from(document.querySelectorAll("button")).some(button => button.textContent === "Confirm" && !button.disabled));
    await page.setViewportSize({ width: 360, height: 800 });
    await page.screenshot({ path: `${out}/${theme}-unavailable.png`, fullPage: true });
    assert.ok(await confirm.isEnabled());
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  }
  await confirm.click();
  await page.getByRole("button", { name: "Choose account", exact: true }).waitFor({ timeout: 30000 });
  await client.request({ method: "anvil_mine" as any, params: ["0x3"] as any });
  const response = await page.evaluate(id => chrome.runtime.sendMessage({ type: "reconcileSafeBunker", id }), created.id);
  assert.ok(response.success);
  const result = await page.evaluate(id => chrome.runtime.sendMessage({ type: "getSafeBunkerView", id }), created.id);
  assert.equal(result.view.ownerIndex, 1);
  assert.deepEqual(errors, []);
  await writeFile(`${out}/report.json`, JSON.stringify({ noAcknowledgment: "pass", sharedWarning: "pass", confirmEnabled: "pass", executionAndRotation: "pass", narrowThemes: "pass", errors }, null, 2));
  console.log("Bunker unavailable-preview browser QA passed.");
});
