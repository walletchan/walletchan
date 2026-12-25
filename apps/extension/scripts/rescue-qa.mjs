// pnpm ui:review rescue --matrix. No server, real account or submission.
import { expect } from "@playwright/test";
import { checkBrandAction } from "./ui-form-checks.mjs";

export async function review(page, save) {
  const button = name => page.getByRole("button", { name, exact: true });
  const check = name => page.getByRole("checkbox", { name, exact: true });
  const step = async (name, action) => {
    await checkBrandAction(button(action));
    await save(name);
  };
  await step("Start", "Get started");
  await button("Get started").click();
  await expect(button("Scan assets")).toBeDisabled();
  await step("Empty", "Scan assets");
  await button("Import private key").click();
  await expect(button("Import key")).toBeDisabled();
  await step("Import", "Import key");
  await button("Go back").click();
  await button("Choose account").press("Enter");
  await expect(page.getByRole("heading", { name: "Choose account", exact: true })).toBeFocused();
  await page.getByRole("button", { name: /^Old wallet/ }).press("Enter");
  await page.getByPlaceholder("Address, name or contact").fill("0x" + "2".repeat(40));
  await expect(button("Choose gas payer")).toContainText("Gas wallet");
  await expect(button("Scan assets")).toBeEnabled();
  await step("Accounts", "Scan assets");
  await button("Scan assets").click();
  const eth = check("Select ETH");
  const base = check("Select ETH on Base");
  await eth.press("Space");
  await base.press("Space");
  await expect(page.getByText("2 selected · 2 networks")).toBeVisible();
  await step("Tokens", "Review rescue");
  await button("DeFi").click();
  await expect(page.getByRole("link", { name: "Open Merkl website" })).toBeVisible();
  await expect(page.getByText("$0.00", { exact: true })).toHaveCount(2);
  await save("Positions");
  await button("NFTs").click();
  await expect(check("Hide spam")).toBeChecked();
  await expect(page.getByText("Founding member edition", { exact: true })).toBeVisible();
  await save("NFTs");
  await button("Tokens").click();
  await expect(eth).toBeChecked();
  await expect(base).toBeChecked();
  await button("Review rescue").click();
  for (const chain of ["Ethereum", "Base"]) {
    await expect(button(chain + " error details")).toBeVisible();
    await expect(page.getByRole("alert")).toContainText(chain);
  }
  await step("Unfunded", "Refresh");
  await button("Refresh").click();
  await expect(button("Sign and rescue")).toBeEnabled();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await step("Recovered", "Sign and rescue");
  const rpc = button("RPC settings for Ethereum");
  await rpc.click();
  const drawer = page.getByRole("dialog");
  const endpoint = drawer.locator('button[aria-haspopup="menu"]');
  await endpoint.click();
  const menu = drawer.getByRole("menu");
  await expect(menu).toBeVisible();
  const items = menu.getByRole("menuitem");
  await expect(items.first()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(items.nth(1)).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(items.first()).toBeFocused();
  await save("Endpoints");
  await page.keyboard.press("Escape");
  await expect(endpoint).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(rpc).toBeFocused();
  const remove = button("Remove Base transaction");
  await remove.scrollIntoViewIfNeeded();
  await expect(remove).toBeInViewport({ ratio: 1 });
  await step("Network-rows", "Sign and rescue");
  await remove.click();
  await expect(button("Remove Base transaction")).toHaveCount(0);
  await step("Single", "Sign and rescue");
  await button("Back").click();
  await expect(eth).toBeChecked();
  await expect(base).not.toBeChecked();

  page.on("pageerror", error => console.error("Request screen error", error.message));
  await page.evaluate(() => window.showUnsupportedRequest());
  await expect(page.getByText("Original request")).toBeVisible();
  await expect(button("Unsupported")).toBeDisabled();
  await expect(button("Choose gas payer")).toHaveCount(0);
  await button("Reject").click();
  await expect(page.getByText("Request rejected")).toBeVisible();

  await page.evaluate(() => window.showCompromisedAccounts());
  await button("Get started").click();
  await expect(page.getByText("Gas wallet", { exact: true })).toBeVisible();
  await button("Choose account").click();
  await page.getByRole("button", { name: /^Old wallet/ }).press("Enter");
  await expect(page.getByText("Old wallet", { exact: true })).toBeVisible();

  await page.clock.install();
  await page.evaluate(() => window.showPendingReceipt());
  await expect(page.getByText("Inclusion unverified · checking again…")).toBeVisible();
  await page.clock.fastForward(12001);
  await expect(page.getByText("Assets received")).toBeVisible();
}
