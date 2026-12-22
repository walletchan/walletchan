import { expect, type Page } from "@playwright/test";
import { keccak256, type Hex } from "viem";
import type { CompletedTransaction } from "../src/chrome/history/types";

export async function checkRescueActivity(page: Page, sourceId: string, payer: string, base: Hex, ethereum?: Hex) {
  const owner = await page.evaluate(async (sourceId) => {
    const accounts = await chrome.runtime.sendMessage({ type: "getAccounts" });
    return accounts.find((a: { id: string }) => a.id === sourceId).address as string;
  }, sourceId);
  const history = async (address: string) => {
    const { items } = await page.evaluate((ownerAddress) =>
      chrome.runtime.sendMessage({ type: "getTxHistoryPage", ownerAddress }), address);
    return (items as CompletedTransaction[]).filter((row) => row.rescueMeta);
  };
  const [rows, payerRows] = await Promise.all([history(owner), history(payer)]);
  expect(payerRows).toHaveLength(0);
  expect(rows).toHaveLength(ethereum ? 2 : 1);
  for (const [chainId, raw] of [[8453, base], [1, ethereum]] as const) {
    if (!raw) continue;
    const entry = rows.find((row) => row.chainId === chainId);
    expect(entry).toMatchObject({
      accountId: sourceId, status: "pending", broadcastUncertain: chainId === 8453,
      txHash: keccak256(raw), rescueMeta: { recipient: "0x" + "3".repeat(40), assets: [{ kind: "native" }] },
    });
    expect(entry!.tx.from.toLowerCase()).toBe(owner.toLowerCase());
    expect(entry!.rescueMeta!.payer.toLowerCase()).toBe(payer.toLowerCase());
    expect(BigInt(entry!.rescueMeta!.assets[0].amount)).toBeGreaterThan(0n);
    expect(entry!.tx.data).toBeUndefined();
  }
}

export async function openRescueActivity(page: Page, sourceId: string) {
  await page.evaluate((accountId) => chrome.runtime.sendMessage({ type: "setActiveAccount", accountId }), sourceId);
  await page.reload();
  const walletUrl = page.url();
  const tabCount = page.context().pages().length;
  const banner = page.getByRole("button", { name: /Compromised.*Rescue funds/ });
  await expect(banner).toBeVisible();
  await banner.click();
  await expect(page).toHaveURL(walletUrl + "#rescue");
  await expect(page.getByRole("button", { name: "Get started" })).toBeVisible();
  expect(page.context().pages()).toHaveLength(tabCount);
  await page.getByRole("button", { name: "Go back", exact: true }).press("Enter");
  await expect(page).toHaveURL(walletUrl);
  await expect(banner).toBeVisible();
  await expect(page.locator("body")).toHaveClass(/fullscreen-mode/);
  expect(page.context().pages()).toHaveLength(tabCount);
  await page.getByText("Activity", { exact: true }).click({ timeout: 10000 });
  const rescues = page.getByRole("button", { name: "Open transaction details for Rescue funds" });
  await expect(rescues).toHaveCount(2);
  await expect(page.getByText("Ethereum", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Base", { exact: true }).first()).toBeVisible();
  await rescues.first().click();
  await expect(page.getByText("Selected assets", { exact: true })).toBeVisible();
  await expect(page.getByText("Gas payer", { exact: true })).toBeVisible();
  await expect(page.getByText("Recipient", { exact: true })).toBeVisible();
  await expect(page.getByText("Transaction summary", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Speed up", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Go back", exact: true }).click();
  await expect(rescues).toHaveCount(2);
}
