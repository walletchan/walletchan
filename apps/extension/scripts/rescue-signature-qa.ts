import { expect, type Page } from "@playwright/test";
import { getAddress, recoverMessageAddress, recoverTypedDataAddress, stringToHex, type Hex } from "viem";
import { createSiweMessage } from "viem/siwe";

/** Exercise the actual injected provider, review popup and return path in the disposable Rescue profile. */
export async function checkRescueSignatures(dapp: Page, source: string, regular: Page, checkDraft: () => Promise<void>) {
  const address = getAddress(source);
  const url = new URL(dapp.url());
  const chainId = Number(await dapp.evaluate(() =>
    (window as any).__walletQa.provider.request({ method: "eth_chainId" }),
  ));
  const message = createSiweMessage({
    address,
    chainId,
    domain: url.host,
    uri: url.href,
    version: "1",
    nonce: crypto.randomUUID().replaceAll("-", ""),
    issuedAt: new Date(),
    statement: "Sign in to the offline rescue test.",
  });
  const typed = {
    domain: { name: "Rescue QA", version: "1", chainId },
    types: { Review: [{ name: "purpose", type: "string" }] },
    primaryType: "Review",
    message: { purpose: "Verify account access" },
  } as const;
  const payload = {
    ...typed,
    types: {
      EIP712Domain: [
        { name: "name", type: "string" },
        { name: "version", type: "string" },
        { name: "chainId", type: "uint256" },
      ],
      ...typed.types,
    },
  };
  for (const request of [
    { method: "personal_sign", params: [stringToHex(message), address] },
    { method: "eth_signTypedData_v4", params: [address, JSON.stringify(payload)] },
  ]) {
    const popupReady = dapp.context().waitForEvent("page", { timeout: 15000 });
    await dapp.evaluate((request) => {
      const qa = (window as any).__walletQa;
      qa.signature = qa.provider.request(request).then(
        (signature: string) => ({ signature }),
        (error: Error) => ({ error: error.message }),
      );
    }, request);
    const popup = await popupReady;
    popup.setDefaultTimeout(12000);
    try {
      if (request.method === "personal_sign") {
        await expect(popup.getByText("Sign in to " + url.hostname, { exact: true })).toBeVisible();
      }
      await expect(popup.getByText("Validation failed", { exact: true })).toHaveCount(0);
      await expect(regular.getByRole("button", { name: "Sign", exact: true })).toBeVisible();
      await checkDraft();
      await popup.getByRole("button", { name: "Sign", exact: true }).click();
      const result = await dapp.evaluate(() => (window as any).__walletQa.signature);
      expect(result.error).toBeUndefined();
      const signature = result.signature as Hex;
      const signedBy = request.method === "personal_sign"
        ? await recoverMessageAddress({ message, signature })
        : await recoverTypedDataAddress({ ...typed, signature });
      expect(signedBy).toBe(address);
    } finally {
      if (!popup.isClosed()) await popup.close();
    }
  }
  console.log("Verified SIWE and typed-data signatures from the flagged source");
}
