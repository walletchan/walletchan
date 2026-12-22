import { expect, type Page } from "@playwright/test";

/** Choose an existing source, then replace it with a disposable key in the offline profile. */
export async function checkRescueSource(page: Page) {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const back = button("Go back");
  const choose = button("Choose account");
  const importKey = button("Import private key");
  const divider = page.getByText("or", { exact: true });
  const notice = page.getByText(/This address will be marked as/);
  const info = button("How transactions will be sent");
  const tooltip = page.getByRole("tooltip");
  const explanation = "Another account pays gas. Private submission is the default where available.";
  const secret = page.getByLabel("Compromised private key");
  const vault = page.getByText(/saved in your encrypted vault/);
  const submit = button("Import key");
  const disposableKey = "0x" + "22".repeat(32);
  const picker = page.getByRole("heading", { name: "Choose account", exact: true });

  await button("Get started").click({ timeout: 20000 });
  await back.click();
  await button("Get started").click();
  await expect(page.getByLabel("Rescue network")).toHaveCount(0);
  await expect(page.getByLabel("Private relay")).toHaveCount(0);
  await expect(notice).toHaveCount(0);
  await expect(button("Scan assets")).toBeDisabled();
  await expect(page.getByText("Choose account", { exact: true })).toBeVisible();
  await expect(divider).toBeVisible();
  await importKey.click();
  await expect(vault).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await info.hover();
  await expect(tooltip).toHaveText(explanation);
  await secret.hover();
  await expect(tooltip).toHaveCount(0);
  await expect(submit).toBeDisabled();
  await secret.fill("   ");
  await expect(submit).toBeDisabled();
  await secret.fill(disposableKey);
  await expect(submit).toBeEnabled();
  await secret.clear();
  await expect(submit).toBeDisabled();
  await secret.fill("discard on back");
  await back.press("Enter");
  await expect(importKey).toBeVisible();
  await choose.press("Enter");
  await expect(picker).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(choose).toBeFocused();
  await expect(notice).toHaveCount(0);

  await choose.click();
  await expect(picker).toBeFocused();
  await page.locator("[data-identity-address] button[aria-label]").first().press("Enter");
  await expect(notice).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await info.focus();
  await expect(tooltip).toHaveText(explanation);
  await page.keyboard.press("Escape");
  await expect(tooltip).toHaveCount(0);
  await expect(page.getByText(/Use an undelegated wallet/)).toHaveCount(0);
  await expect(divider).toHaveCount(0);
  await expect(importKey).toHaveCount(0);
  const openImport = async () => {
    await choose.click();
    await expect(picker).toBeFocused();
    await expect(button("Add account")).toHaveCount(0);
    await importKey.press("Enter");
    await expect(secret).toHaveValue("");
    await expect(vault).toBeVisible();
    await expect(submit).toBeDisabled();
  };
  await openImport();
  await secret.fill("also discard on back");
  await back.click();
  await expect(notice).toBeVisible();
  await expect(importKey).toHaveCount(0);
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await openImport();
  await secret.fill(disposableKey);
  await expect(submit).toBeEnabled();
  await submit.click();
  await page.getByText("Compromised", { exact: true }).waitFor({ timeout: 15000 });
  await expect(info).toHaveCount(0);
  await expect(importKey).toHaveCount(0);
  await expect(divider).toHaveCount(0);

  await choose.click();
  await expect(picker).toBeFocused();
  const rows = page.locator("[data-identity-address]");
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: "Compromised" })).toHaveCount(1);
  const sizes = await rows.evaluateAll((items) =>
    items.map((row) => ({ height: row.clientHeight, overflow: row.scrollWidth > row.clientWidth })),
  );
  expect(sizes[0].overflow).toBe(false);
  expect(sizes[1]).toEqual(sizes[0]);
  await page.keyboard.press("Escape");
  await expect(choose).toBeFocused();
}

/** Exercise the real seed group, account picker and payer menu in a disposable vault. */
export async function checkSameSeedSource(page: Page) {
  const [payer] = await page.evaluate(() => chrome.runtime.sendMessage({ type: "getAccounts" }));
  const derived = await page.evaluate(
    (seedGroupId) =>
      chrome.runtime.sendMessage({ type: "deriveSeedAccount", seedGroupId, displayName: "Exposed wallet" }),
    payer.seedGroupId,
  );
  expect(derived.success, derived.error).toBe(true);
  await page.evaluate(
    (accountId) => chrome.runtime.sendMessage({ type: "setActiveAccount", accountId }),
    payer.id,
  );
  await page.reload();
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const warning = page.getByRole("status").filter({ hasText: /seed phrase/ });
  const input = page.getByPlaceholder("Address, name or contact");
  await button("Get started").click();
  await button("Choose account").click();
  const source = derived.account.address.toLowerCase();
  await page.locator(`[data-identity-address="${source}"] button[aria-label]`).first().press("Enter");
  await expect(page.getByText(/This address will be marked as/)).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /Mark as compromised/ })).toHaveCount(0);
  await expect(warning).toHaveCount(0);
  await button("Contacts").click();
  await page.getByPlaceholder("Name or address").fill(payer.address);
  await page.getByRole("button", { name: new RegExp(payer.address.slice(0, 6), "i") }).press("Enter");
  await expect(warning).toContainText("The recipient and gas payer share");
  await expect(button("Scan assets")).toBeEnabled();
  const gas = button("Choose gas payer");
  const options = page.getByRole("menuitem");
  await gas.click();
  await expect(options).toHaveCount(1);
  await expect(options).toHaveAttribute("aria-current", "true");
  await page.getByRole("menu").press("Escape");
  await expect(gas).toHaveAttribute("aria-expanded", "false");
  await input.clear();
  await input.press("Escape");
  await expect(warning).toHaveCount(0);
  await expect(button("Choose gas payer")).toBeVisible();
  await input.fill(payer.address.toLowerCase());
  await expect(warning).toContainText("The recipient and gas payer share");
  await gas.press("ArrowUp");
  await expect(options).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(gas).toHaveAttribute("aria-expanded", "false");
  await expect(gas).toBeEnabled();
  await expect(button("Scan assets")).toBeEnabled();
  await button("Scan assets").click();
  await expect(button("Review rescue")).toBeVisible({ timeout: 15000 });
}
