import assert from "node:assert/strict";
import AxeBuilder from "@axe-core/playwright";
import { writeFile } from "node:fs/promises";
import { deployBunkerFixture, withBunkerQa } from "./bunker-qa-support";

let revertNextExecution = false;
const target = "0x3333333333333333333333333333333333333333";
await withBunkerQa({
  out: "/tmp/bunker-revert-warning-qa",
  registration: "worker",
  async intercept(request, client) {
    if (request.method === "eth_sendRawTransaction" && revertNextExecution) {
      revertNextExecution = false;
      await client.request({ method: "anvil_setCode" as any, params: [target, "0x60006000fd"] as any });
    }
  },
}, async (fixture) => {
  const { page, client, out, errors } = fixture;
  const created = await deployBunkerFixture(fixture);
  await page.evaluate(async accountId => chrome.runtime.sendMessage({ type: "setActiveAccount", accountId }), created.accountId);
  await page.reload();
  const ownerIndex = async () => (await page.evaluate(async id => chrome.runtime.sendMessage({ type: "getSafeBunkerView", id }), created.id)).view.ownerIndex;
  page.setDefaultTimeout(15000);
  const start = await ownerIndex();
  const command = async (message: any) => {
    const result = await page.evaluate(message => chrome.runtime.sendMessage(message), message);
    assert.ok(result?.success, JSON.stringify(result)); return result;
  };
  const execute = async (id: string, fail: boolean, recovery = false) => {
    const request = recovery ? (await command({ type: "createSafeBunkerRecovery", accountId: created.accountId })).result.id : id;
    if (!recovery) await command({ type: "createSafeBunkerRequest", id, accountId: created.accountId, chainId: 11155111,
      calls: [{ to: target, value: "0", data: "0x", operation: 0 }] });
    await command({ type: "getSafeBunkerView", id: created.id });
    const reviewed = await command({ type: "reviewSafeBunkerRequest", accountId: created.accountId, requestId: request, payerId: created.payerId, gas: null });
    const operation = reviewed.view.operations.find((op: any) => op.id === request);
    revertNextExecution = fail;
    await command({ type: "confirmSafeBunkerRequest", accountId: created.accountId, requestId: request, digest: operation.reviewDigest, remember: false });
    await client.request({ method: "anvil_mine" as any, params: ["0x3"] as any });
    await command({ type: "reconcileSafeBunker", id: created.id });
    return request;
  };
  const warning = page.getByRole("button", { name: "Last Tx reverted, Rotate owner", exact: true });
  await execute("qa-reverted", true);
  await page.reload();
  await warning.waitFor({ timeout: 30000 });
  assert.equal(await ownerIndex(), start);
  await page.waitForFunction(async () => await chrome.action.getBadgeText({}) === "•");
  assert.deepEqual(await page.evaluate(() => chrome.action.getBadgeBackgroundColor({})), [220, 38, 38, 255]);
  await command({ type: "setActiveAccount", accountId: created.payerId });
  await page.reload(); await warning.waitFor({ state: "hidden" });
  assert.equal(await page.evaluate(() => chrome.action.getBadgeText({})), "•", "switching accounts cannot clear the notification");
  await command({ type: "setActiveAccount", accountId: created.accountId });
  await page.reload(); await warning.waitFor();
  for (const theme of ["midnight", "bauhaus"]) {
    await page.evaluate(theme => chrome.storage.local.set({ selectedThemeId: theme }), theme);
    await page.reload(); await warning.waitFor();
    await page.setViewportSize({ width: 360, height: 780 });
    await page.screenshot({ path: `${out}/${theme}-warning.png`, fullPage: true });
    const box = await warning.boundingBox(); assert.ok(box && box.height >= 52 && box.width <= 360);
    const style = await warning.evaluate(el => ({ bg: getComputedStyle(el).backgroundColor, fg: getComputedStyle(el).color }));
    assert.notEqual(style.bg, style.fg);
    await warning.focus(); await page.keyboard.press("Enter");
    await page.getByRole("heading", { name: "Rotate owner", exact: true }).waitFor();
    await page.getByRole("button", { name: "Review rotation", exact: true }).waitFor();
    await page.screenshot({ path: `${out}/${theme}-rotation-shortcut.png`, fullPage: true });
    await page.getByRole("button", { name: "Go back", exact: true }).click();
    await page.getByRole("button", { name: /^Rotate owner/ }).click();
    await page.getByRole("heading", { name: "Rotate owner", exact: true }).waitFor();
    await page.getByRole("button", { name: "Go back", exact: true }).click();
    await page.getByRole("button", { name: "Go back", exact: true }).click();
    await warning.waitFor();
    const axe = await new AxeBuilder({ page }).include('[data-bunker-revert-warning]').withTags(["wcag2a", "wcag2aa"]).analyze();
    assert.deepEqual(axe.violations, []);
  }
  await client.request({ method: "anvil_setCode" as any, params: [target, "0x"] as any });
  await execute("qa-new-request", false);
  await page.reload(); await warning.waitFor({ state: "hidden" });
  assert.equal(await ownerIndex(), start + 1);
  await page.waitForFunction(async () => await chrome.action.getBadgeText({}) === "");
  await execute("qa-second-revert", true);
  await page.reload(); await warning.waitFor();
  await client.request({ method: "anvil_setCode" as any, params: [target, "0x"] as any });
  await execute("qa-manual-rotation", false, true);
  await page.reload(); await warning.waitFor({ state: "hidden" });
  assert.equal(await ownerIndex(), start + 2);
  await page.waitForFunction(async () => await chrome.action.getBadgeText({}) === "");
  assert.deepEqual(errors, []);
  await writeFile(`${out}/report.json`, JSON.stringify({ revertedWarning: "pass", rotationShortcut: "pass", freshRequestSameSuccessor: "pass", manualRotation: "pass", badge: "pass", narrowThemesAndKeyboard: "pass", errors }, null, 2));
  console.log("Bunker revert warning browser QA passed.");
});
