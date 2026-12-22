import { encodeAbiParameters, getAddress, namehash, toHex, type Hex } from "viem";
import { expect, type Page } from "@playwright/test";

// Use the native row, which is available even when offline discovery fails.
export async function checkContractRecipient(page: Page, recipient: string) {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.getByPlaceholder("Address, name or contact").fill(recipient);
  await button("Choose gas payer").click();
  await page.getByRole("menuitem").first().click();
  await button("Scan assets").click();
  await page.getByRole("checkbox", { name: "Select ETH", exact: true }).press("Space");
  const confirm = button("Sign and rescue");
  for (const back of [true, false]) {
    await button("Review rescue").click();
    await expect(page.getByText("Smart contract recipient", { exact: true })).toBeVisible();
    await expect(page.getByRole("checkbox")).toHaveCount(0);
    await expect(page.getByText("Smart contract recipient", { exact: true })).toBeInViewport();
    await expect(confirm).toBeEnabled();
    if (back) await button("Go back").click();
  }
  // No relay is installed yet. Signing after the warning should reach the simulation gate.
  await confirm.click();
  await expect(page.getByRole("alert").filter({ hasText: /simulate/ })).toBeVisible();
  await expect(button("Refresh")).toBeEnabled();
  await button("Go back").click();
  await button("Go back").click();
}

// The real extension resolver runs against synthetic Universal Resolver results.
export async function checkRecipientPicker(page: Page, payer: string, source: string) {
  const contact = ("0x" + "3".repeat(40)) as Hex;
  const other = ("0x" + "4".repeat(40)) as Hex;
  const name = "rescue-test.eth";
  const alternate = await page.evaluate(() =>
    chrome.runtime.sendMessage({
      type: "addPrivateKeyAccount",
      privateKey: "0x" + "33".repeat(32),
      displayName: "Alternate payer",
    }),
  );
  expect(alternate.success, alternate.error).toBe(true);
  const response = (address: Hex) =>
    encodeAbiParameters(
      [{ type: "bytes" }, { type: "address" }],
      [encodeAbiParameters([{ type: "bytes" }], [address]), other],
    );
  await page.evaluate(
    ({ hash, mainnetCoin, one, two }) => {
      const original = window.fetch;
      window.fetch = async (url, init) => {
        if (typeof init?.body === "string" && init.body.includes(hash)) {
          const { id, method, params } = JSON.parse(init.body);
          if (method === "eth_call" && params[0].data.includes("f1cb7e06" + hash)) {
            const result = params[0].data.includes(hash + mainnetCoin) ? one : two;
            return Response.json({ jsonrpc: "2.0", id, result });
          }
        }
        return original(url, init);
      };
    },
    {
      hash: namehash(name).slice(2),
      mainnetCoin: toHex(60, { size: 32 }).slice(2),
      one: response(payer as Hex),
      two: response(other),
    },
  );
  const saved = await page.evaluate(
    (address) => chrome.runtime.sendMessage({ type: "createAddressContact", address, label: "Cold storage" }),
    contact,
  );
  expect(saved.success).toBe(true);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const input = page.locator("#send-recipient");
  const last = page.getByText("Last used", { exact: true });
  await expect(last).toHaveCount(0);
  const search = page.getByPlaceholder("Name or address");
  const book = button("Contacts");
  const scan = button("Scan assets");
  const gas = button("Choose gas payer");
  const remember = page.getByRole("checkbox", { name: "Use as default", exact: true });
  await input.fill(source);
  await expect(page.getByText(/Choose a different recipient address/)).toBeVisible();
  await expect(scan).toBeDisabled();
  await input.clear();
  await book.press("Enter");
  await expect(search).toBeFocused();
  await expect(page.getByRole("button", { name: /Exposed wallet/ })).toHaveCount(0);
  await search.fill(payer);
  await search.press("Escape");
  await expect(book).toBeFocused();
  await book.click();
  await expect(search).toHaveValue("");
  await search.fill(payer);
  await page.getByRole("button", { name: new RegExp(payer.slice(0, 6), "i") }).press("Enter");
  await expect(input).toHaveValue(payer);
  await expect(scan).toBeEnabled();
  await expect(gas).toContainText(new RegExp(payer.slice(0, 6), "i"));
  await expect(remember).toBeChecked();
  await remember.press("Space");
  await input.fill(alternate.account.address.toLowerCase());
  await expect(gas).toContainText("Alternate payer");
  await expect(remember).not.toBeChecked();
  await book.click();
  await search.fill("cold");
  await page.getByRole("button", { name: /^Use Cold storage/ }).click();
  await expect(input).toHaveValue(contact);
  await expect(gas).toHaveText("Choose account");
  await expect(scan).toBeDisabled();
  await book.click();
  await page.getByLabel("Back", { exact: true }).click();
  await expect(input).toHaveValue(contact);
  await input.fill("Cold");
  await expect(page.getByRole("option", { name: /Cold storage/ })).toBeVisible();
  await expect(input).not.toHaveAttribute("aria-invalid", "true");
  await expect(scan).toBeDisabled();
  await input.press("Enter");
  await expect(input).toHaveValue(contact);
  await input.fill(name);
  await expect(scan).toBeDisabled();
  await expect(scan).toBeEnabled();
  await expect(gas).toContainText(new RegExp(payer.slice(0, 6), "i"));
  await gas.click();
  await expect(page.getByRole("menuitem")).toHaveCount(2);
  await expect(page.getByText("Ethereum balance", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("menu").getByLabel("Loading balance")).toHaveCount(0);
  await expect(page.getByRole("menu")).not.toContainText(/Unavailable|Clear selection| ETH/);
  const alternatePayer = page.getByRole("menuitem").filter({ hasText: "Alternate payer" });
  await alternatePayer.click();
  await expect(gas).toContainText("Alternate payer");
  await gas.click();
  await page.getByRole("menuitem").filter({ hasText: new RegExp(payer.slice(0, 6), "i") }).click();
  await expect(gas).toContainText(new RegExp(payer.slice(0, 6), "i"));
  await gas.click();
  await alternatePayer.click();
  await input.fill("not-an-address");
  await expect(scan).toBeDisabled();
  await input.fill(name);
  await expect(scan).toBeEnabled();
  await expect(gas).toContainText("Alternate payer");
  await scan.click();
  const ethereum = page.getByRole("checkbox", { name: "Select ETH", exact: true });
  const base = page.getByRole("checkbox", { name: "Select ETH on Base", exact: true });
  await expect(page.getByLabel("Rescue network")).toHaveCount(0);
  await expect(page.getByText("Flashbots", { exact: true })).toHaveCount(0);
  await expect(ethereum).toBeVisible();
  await expect(base).toBeVisible();
  await base.press("Space");
  await expect(page.getByText(/resolves to a different address/)).toBeVisible();
  await expect(button("Review rescue")).toBeDisabled();
  await base.press("Space");
  await ethereum.press("Space");
  await expect(button("Review rescue")).toBeEnabled();
  await base.press("Space");
  await button("Review rescue").click();
  await expect(page.getByText(/Base · This name does not resolve to the same address/)).toBeVisible();
  await button("Go back").click();
  await base.press("Space");
  await button("Review rescue").click();
  await expect(page.getByText(getAddress(payer), { exact: true })).toBeVisible();
  await expect(page.getByText("Alternate payer", { exact: true })).toBeVisible();
  await button("Go back").click();
  await button("Go back").click();
  await expect(input).toHaveValue(name);
  await input.fill(name + "@eip155:8453");
  await expect(page.getByText("Recipient chain mismatch")).toBeVisible();
  await expect(scan).toBeDisabled();
  await page.getByRole("button", { name: /Switch to.*Base/ }).click();
  await expect(remember).toBeVisible();
  await expect(remember).not.toBeChecked();
  await expect(page.getByText("Base balance", { exact: true })).toHaveCount(0);
  await expect(scan).toBeEnabled();
  await scan.click();
  await base.press("Space");
  await expect(button("Review rescue")).toBeEnabled();
  await ethereum.press("Space");
  await expect(page.getByText(/Recipient chain mismatch/)).toBeVisible();
  await expect(button("Review rescue")).toBeDisabled();

  // Back within a rescue preserves the draft. Leaving setup discards it.
  await button("Go back").click();
  await expect(input).toHaveValue(name + "@eip155:8453");
  await expect(gas).toContainText("Alternate payer");
  for (const back of ["Back", "Go back"]) {
    await button(back).click();
    await button("Get started").click();
    await expect(page.getByText("Exposed wallet", { exact: true })).toBeVisible();
    await expect(button("Import private key")).toHaveCount(0);
    await expect(scan).toBeDisabled();
    await expect(input).toHaveValue(other);
    await expect(last).toBeVisible();
    await expect(button("Last used")).toHaveCount(0);
    await expect(gas).toHaveText("Choose account");
    await input.clear();
    await expect(input).toHaveValue("");
    await expect(last).toHaveCount(0);
    await input.fill(payer);
    await expect(remember).toBeChecked();
    await remember.press("Space");
  }
  // The first flagged source wins only on a fresh start. Selecting another
  // source must survive opening and cancelling the key import form.
  await button("Back").click();
  const flagged = await page.evaluate((accountId) =>
    chrome.runtime.sendMessage({ type: "setCompromised", accountId, enabled: true }), alternate.account.id);
  expect(flagged.success, flagged.error).toBe(true);
  await button("Get started").click();
  await expect(page.getByText("Exposed wallet", { exact: true })).toBeVisible();
  await button("Choose account").click();
  const alternateSource = page.getByRole("button", { name: /^Alternate payer .*Compromised/ });
  await expect(alternateSource).toBeVisible();
  await page.getByText("Alternate payer", { exact: true }).click();
  await expect(input).toHaveValue("");
  await expect(last).toHaveCount(0);
  await button("Choose account").click();
  await page.getByText("Exposed wallet", { exact: true }).click();
  await expect(input).toHaveValue(other);
  await expect(last).toBeVisible();
  await button("Choose account").click();
  await alternateSource.press("Enter");
  await button("Choose account").click();
  await button("Import private key").click();
  await button("Go back").click();
  await expect(page.getByText("Alternate payer", { exact: true })).toBeVisible();
  await button("Back").click();
  await button("Get started").click();
  await expect(page.getByText("Exposed wallet", { exact: true })).toBeVisible();
  console.log(
    "Verified automatic payer selection, manual override, wallet and contact selection, ENS, pinned review and draft reset",
  );
}
