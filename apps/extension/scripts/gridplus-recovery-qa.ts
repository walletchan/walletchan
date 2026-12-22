import assert from "node:assert/strict";
import path from "node:path";
import { expect, type Page, type Worker } from "@playwright/test";

/** Only the disposable local Lattice simulator may forget its pairing. */
export async function exerciseGridPlusRecovery(simulator: Page, confirmation: Page, worker: Worker,
  dapp: Page, output: string, action: "Sign" | "Confirm") {
  assert.equal(new URL(simulator.url()).origin, "http://127.0.0.1:9003");
  const snapshot = () => worker.evaluate(() => chrome.storage.local.get(["accounts", "gridplusPairings"]));
  const before = await snapshot();
  const capture = async (step: string) => {
    await confirmation.mouse.move(0, 0);
    await confirmation.waitForTimeout(300);
    await confirmation.screenshot({ path: path.join(output, action + "-" + step + ".png") });
  };
  const button = (name: string) => confirmation.getByRole("button", { name, exact: true });
  await simulator.evaluate(() => window.dispatchEvent(new CustomEvent("lattice-device-command", {
    detail: { deviceId: "SD0001", command: "reset_device", data: { resetType: "connection" } },
  })));
  await capture("review");
  await button(action).click();
  await expect(button("Reconnect GridPlus")).toBeVisible({ timeout: 15_000 }).catch(async error => {
    await capture("failure"); throw error;
  });
  await capture("disconnected");
  await confirmation.keyboard.press("Escape");
  await button("Reconnect").click();
  await button("Reconnect GridPlus").click();
  const code = confirmation.getByLabel("Pairing code");
  await expect(code).toBeVisible({ timeout: 25_000 });
  await capture("code");
  await code.fill(process.env.GRIDPLUS_QA_PAIRING_CODE || "12345678");
  await button("Pair GridPlus").click();
  await expect(button("Back to review")).toBeVisible({ timeout: 30_000 }).catch(async error => {
    await capture("failed-pair"); throw error;
  });
  await capture("success");
  await button("Back to review").click();
  await expect(button(action)).toBeEnabled({ timeout: 20_000 });
  await capture("returned");
  assert.deepEqual(await snapshot(), before);
  assert.equal(await dapp.evaluate((kind) => {
    const qa = (window as any).__walletQa;
    return Boolean(kind === "Sign" ? qa.signature || qa.signError : qa.transactionHash || qa.transactionError);
  }, action), false);
  assert.equal(await simulator.getByRole("button", { name: "Approve", exact: true }).isVisible(), false);
}
