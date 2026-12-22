import { expect, type Page, type Worker } from "@playwright/test";
import type { Fixture } from "./rescue-public-qa";

export async function checkRemoval(page: Page, worker: Worker) {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const info = button("Base error details");
  const tooltip = page.getByRole("tooltip");
  const message = "Too many requests. Wait a moment or switch RPCs.";
  await expect(button("Ethereum error details")).toHaveCount(0);
  await info.hover();
  await expect(tooltip).toHaveText(message);
  await button("Remove Base transaction").hover();
  await expect(tooltip).toHaveCount(0);
  await info.focus();
  await expect(tooltip).toHaveText(message);
  await button("Remove Base transaction").click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(button("Sign and rescue")).toBeEnabled();

  await button("Go back").click();
  const base = page.getByRole("checkbox", { name: "Select ETH on Base", exact: true });
  const eth = page.getByRole("checkbox", { name: "Select ETH", exact: true });
  await expect(eth).toBeChecked();
  await expect(base).not.toBeChecked();
  await button("Review rescue").click();
  await button("Remove Ethereum transaction").click();
  await expect(page.getByRole("heading", { name: "Choose assets" })).toBeVisible();
  await expect(eth).not.toBeChecked();
  await expect(button("Review rescue")).toBeDisabled();

  await base.press("Space");
  await eth.press("Space");
  await worker.evaluate(() => { (globalThis as Fixture).limitBaseOnce = true; });
  await button("Review rescue").click();
  await expect(button("Refresh")).toBeEnabled();
  await expect(info).toBeVisible();
  const checks = () => worker.evaluate(() => (globalThis as Fixture).ethereumChecks);
  const before = await checks();
  const fee = button("Gas fee on Ethereum");
  await fee.click();
  await page.getByRole("button", { name: /^Fast/ }).click();
  await expect(fee).toContainText("Fast");
  await button("Remove Base transaction").click();
  await expect(button("Sign and rescue")).toBeEnabled();
  await expect(button("Gas fee on Base")).toHaveCount(0);
  await expect(fee).toContainText("Fast");
  expect(await checks()).toBe(before);
}
