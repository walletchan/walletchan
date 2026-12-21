import { expect } from "@playwright/test";

export async function checkSendFooter(page) {
  const signer = page.getByText("Local signer", { exact: true });
  const label = page.getByText("Signing with", { exact: true });
  const body = page.locator("[data-screen-scroll-owner]");
  const cancel = page.getByRole("button", { name: "Cancel", exact: true });
  const review = page.getByRole("button", { name: "Review send", exact: true });
  await expect(signer).toBeInViewport();
  await expect(label).toBeInViewport();
  await expect(cancel).toBeInViewport();
  await expect(review).toBeInViewport();
  const scroll = await body.boundingBox();
  const account = await signer.boundingBox();
  expect(account.y).toBeGreaterThanOrEqual(scroll.y + scroll.height);
  expect(account.y + account.height).toBeLessThan((await review.boundingBox()).y);
}
