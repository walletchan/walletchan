import { expect, type BrowserContext, type Page } from "@playwright/test";

// Replace only the offline popup's asset preview. All quotes still go through the worker.
export async function mockIncomingPreview(context: BrowserContext, batch: boolean) {
  const token = {
    address: "0x" + "a".repeat(40), symbol: "USDC", name: "USD Coin", decimals: 6,
    rawDelta: "201234567", formattedAmount: "201.234567", direction: "in", valueUsd: 201.23,
  };
  const nativeChange = batch ? {
    ...token, address: "native", name: "Ether", symbol: "ETH", decimals: 18,
    rawDelta: "123456789123456789", formattedAmount: "0.123457",
  } : null;
  const nft = (standard: "erc721" | "erc1155", tokenId: string | null, amount: string) => ({
    ...token, address: "0x" + (standard === "erc721" ? "b" : "c").repeat(40),
    symbol: standard === "erc721" ? "ART" : "PASS", name: standard === "erc721" ? "Art" : "Pass",
    decimals: 0, rawDelta: amount, formattedAmount: amount, valueUsd: null, nft: { standard, tokenId, amount },
  });
  await context.addInitScript((preview) => {
    if (location.protocol !== "chrome-extension:") return;
    const send = chrome.runtime.sendMessage.bind(chrome.runtime);
    Object.assign(chrome.runtime, {
      sendMessage(message: { type: string }, ...args: unknown[]) {
        if (!["simulateAssetChanges", "simulateBatchAssetChanges", "simulateBatchAssetChangesNonAtomic"].includes(message.type))
          return Reflect.apply(send, chrome.runtime, [message, ...args]);
        const respond = args[0] as (value: unknown) => void;
        queueMicrotask(() => respond(preview));
      },
    });
  }, {
    txSuccess: true, simulationFailed: false, metadataComplete: true, nativeChange,
    tokenChanges: process.argv.includes("--missing-ids")
      ? [token, nft("erc721", null, "3"), nft("erc721", "0", "1")]
      : batch
      ? [token, nft("erc721", "0", "1"), nft("erc721", "2", "1"), nft("erc1155", "7", "4")]
      : [token],
    approvalChanges: [], approvalDetectionIncomplete: false,
  });
}

export async function checkIncomingPreview(popup: Page, recipient: string, batch: boolean, saved?: string) {
  const button = (name: string) => popup.getByRole("button", { name, exact: true });
  const toggle = popup.getByRole("checkbox", { name: /^Forward received tokens( to)?$/ });
  const sign = button("Sign privately");
  const field = popup.getByPlaceholder("Address, name or contact");
  await expect(toggle).toBeChecked();
  await expect(toggle).toHaveAccessibleName("Forward received tokens to");
  if (process.argv.includes("--missing-ids")) {
    await field.fill(recipient);
    const ids = popup.getByLabel("Token ID for ART");
    await expect(ids).toHaveValue("");
    await expect(sign).toBeDisabled();
    await ids.fill("1, 0");
    await expect(sign).toBeDisabled();
    await ids.fill("1, 2");
    await expect(sign).toBeEnabled();
    await ids.clear();
    await expect(sign).toBeDisabled();
    await popup.getByRole("checkbox", { name: "Forward ART", exact: true }).press("Space");
    await expect(sign).toBeEnabled();
    console.log("Verified missing IDs, duplicate rejection and exclusion");
    return;
  }
  const actions = button("Show recipient address actions");
  if (saved) {
    await expect(field).toHaveValue(saved);
    await expect(actions).toBeVisible();
    await expect(popup.locator('label[for="send-recipient"]')).toHaveCount(0);
    const label = popup.getByText("Forward received tokens to", { exact: true });
    const pill = actions.locator("..");
    const [inputBox, labelBox, pillBox, editBox] = await Promise.all(
      [field, label, pill, button("Edit amounts")].map(element => element.boundingBox()),
    );
    expect(editBox!.y + editBox!.height).toBeLessThanOrEqual(Math.min(labelBox!.y, pillBox!.y));
    expect(pillBox!.y + pillBox!.height).toBeLessThanOrEqual(inputBox!.y);
    expect(pillBox!.x).toBeGreaterThanOrEqual(labelBox!.x + labelBox!.width);
    const right = (rect: NonNullable<typeof inputBox>) => rect.x + rect.width;
    const center = (rect: NonNullable<typeof inputBox>) => rect.y + rect.height / 2;
    expect(Math.abs(right(pillBox!) - right(inputBox!))).toBeLessThan(2);
    expect(Math.abs(center(pillBox!) - center(labelBox!))).toBeLessThan(2);
    await expect(pill).toContainText("0x5555...5555");
    await actions.hover();
    await expect(button("Copy recipient address")).toBeVisible();
    await popup.keyboard.press("Escape");
    await expect(popup.getByText("Last used", { exact: true })).toBeVisible();
    await expect(sign).toBeEnabled();
    await field.clear();
    await expect(actions).toHaveCount(0);
    await expect(popup.getByText("Last used", { exact: true })).toHaveCount(0);
  }
  await expect(sign).toHaveCount(0);
  await button("Set recipient").click();
  await expect(field).toBeFocused();
  await field.fill(recipient);
  await expect(sign).toBeEnabled();
  await button("Edit amounts").click();
  const amount = popup.getByLabel("Amount in USDC");
  await expect(amount).toHaveValue("201.234567");
  if (batch) {
    const edition = popup.getByLabel("Quantity of PASS #7");
    await expect(edition).toHaveValue("4");
    await edition.fill("5");
    await expect(sign).toBeDisabled();
    await edition.fill("2");
    await expect(sign).toBeEnabled();
    await popup.getByLabel("Forward ART #0").press("Space");
    await expect(popup.getByLabel("Forward ART #0")).not.toBeChecked();
    await expect(popup.getByLabel("Forward ART #2")).toBeChecked();
    await expect(popup.getByLabel("Amount in ETH")).toHaveValue("0.123456789123456789");
    await popup.getByRole("checkbox", { name: "Forward ETH" }).press("Space");
    await expect(popup.getByLabel("Amount in ETH")).toBeDisabled();
  }
  await amount.fill("201.2345671");
  await expect(sign).toBeDisabled();
  await amount.fill("200");
  await expect(sign).toBeEnabled();
  await toggle.press("Space");
  await expect(toggle).toHaveAccessibleName("Forward received tokens");
  await expect(field).toHaveCount(0);
  await expect(sign).toBeEnabled();
  await toggle.press("Space");
  await expect(amount).toHaveValue("200");
  await expect(field).toHaveValue(recipient);
  await button("Reset amounts").click();
  await expect(sign).toBeEnabled();
  console.log("Verified incoming claim selection, exact precision, recipient, edits, opt-out and reset");
}
