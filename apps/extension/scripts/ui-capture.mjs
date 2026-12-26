import { mkdtemp, rm, stat } from "node:fs/promises";
import { chromium, expect } from "@playwright/test";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { checkBrandAction, checkSendFooter } from "./ui-form-checks.mjs";
import { build } from "vite";
import { read, root } from "../../../scripts/ui-references.mjs";

const app = join(root, "apps/extension");

// Build an isolated preview. Keep both the normal preview and the extension untouched.
async function bundle(outDir) {
  const entry = "/ui-review-entry.js";
  await build({
    root: app, configFile: join(app, "vite.config.preview.ts"), logLevel: "error",
    build: { outDir, emptyOutDir: false },
    plugins: [{
      name: "offline-ui-review",
      transformIndexHtml: { order: "pre", handler(html) {
        const original = "/src/preview/index.tsx";
        if (!html.includes(original)) throw Error("Missing preview entry point");
        return html.replace(original, entry);
      }},
      resolveId(id) { if (id === entry) return entry; },
      load(id) { if (id === entry) return read("scripts/ui-preview-fixtures.js"); }
    }],
  });
}

const popup = { width: 360, height: 600, theme: "midnight", frame: "popup" };
const profiles = [
  { ...popup, width: 320, height: 568 },
  popup,
  { ...popup, width: 420, height: 760, frame: "sidepanel" },
  { ...popup, theme: "bauhaus" },
];

async function inspect(page, item, output) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(600); // Allow deferred preview data and transitions to settle.
  await page.waitForFunction(() => [...document.images].every(img => img.complete));
  const problems = await page.evaluate(() => [
    ...[...document.images].filter(img => !img.naturalWidth || (img.naturalWidth === 1 && img.naturalHeight === 1)).map(img => "Broken image " + img.alt),
    ...(document.documentElement.scrollWidth > innerWidth + 1 ? ["Horizontal overflow"] : []),
  ]);
  if (["send", "swap", "swap-review"].includes(item.id)) {
    const icon = page.locator('img[alt="USDC"], button:has-text("USDC") img[alt=""][src^="data:image/png;"]');
    await expect(icon.first()).toBeVisible();
    await expect(icon.first()).toHaveCSS("background-image", /radial-gradient\(.*rgb\(255, 255, 255\).*100% - 1px/);
  }
  await page.screenshot({ path: output, animations: "disabled" });
  const action = {
    send: "Review send", swap: "Review swap", "swap-review": "Confirm Swap",
    "batch-swap": "Confirm", "tx-approval": "Confirm", "tx-fees": "Confirm", signature: "Sign",
  }[item.id];
  if (output.includes("ImportRecipients")) {
    await expect(page.getByRole("button", { name: "Save", exact: true })).toBeInViewport();
  } else if (output.includes("DistributionReview")) {
    await expect(page.getByRole("button", { name: "Confirm send", exact: true })).toBeInViewport({ ratio: 1 });
  } else if (action) await checkBrandAction(page.getByRole("button", { name: action, exact: true }));
  if (problems.length) throw Error(problems.join("\n"));
}

async function checkRankTooltip(page) {
  await page.getByRole("img", { name: "Rank: Elite" }).hover();
  await expect(page.getByRole("tooltip")).toHaveText("Rank: Elite");
  await page.mouse.move(1, 1);
  await expect(page.getByRole("tooltip")).toHaveCount(0);
}

// Exercise the real handoff between editors, including the return to one asset.
async function reviewForm(page, mode, save) {
  const send = mode === "send";
  const button = name => page.getByRole("button", { name, exact: true });
  const toggle = button(send ? "Send multiple" : "Swap multiple");
  const field = page.getByRole("textbox", { name: send ? "Amount" : "Amount to pay", exact: true });
  const recipient = "0x1111111111222222222233333333334444444444";
  const value = send ? "12.34" : "0.5";
  const token = send ? "USDC" : "ETH";
  if (send) {
    await page.locator("#send-recipient").fill(recipient);
    await field.fill(value);
    await field.blur();
  }
  await expect(field).toHaveValue(value);
  const review = button(send ? "Review send" : "Review swap");
  await expect(review).toBeEnabled();
  await save("Single");
  await toggle.click();
  if (send) await expect(page.getByText("5,321.12", { exact: true })).toBeVisible();
  await expect(button(new RegExp(token + ".*Base", "s")).first()).toHaveAttribute("aria-pressed", "true");
  await button(/ETH.*Ethereum/s).first().click();
  await button("Continue with 2 tokens").click();
  await expect(page.getByLabel(token + " amount on Base", { exact: true })).toHaveValue(value);
  const extra = page.getByLabel("ETH amount on Ethereum", { exact: true });
  const balanceButton = button("Use full ETH balance on Ethereum");
  await balanceButton.click();
  await expect(extra).toHaveValue((await balanceButton.getAttribute("title")).split(" ")[0]);
  await extra.fill("0.5");
  await extra.blur();
  await expect(review).toBeEnabled();
  if (!send) {
    await checkRankTooltip(page);
    const fees = button("View fee tiers");
    await expect(fees).toContainText("Swap fee");
    await fees.click();
    await expect(page.getByRole("dialog").getByText("Stake $WCHAN and lower fees!")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await save("Multiple");
  await button("Remove ETH on Ethereum").click();
  await expect(toggle).toBeVisible();
  await expect(field).toHaveValue(value);
  await expect(review).toBeEnabled();
  if (send) {
    await expect(page.locator("#send-recipient")).toHaveValue(recipient);
    await checkSendFooter(page);
    await button("Multiple").click();
    const first = page.getByLabel("Recipient 1 amount", { exact: true });
    const second = page.getByLabel("Recipient 2 amount", { exact: true });
    const split = page.getByLabel("Split equally", { exact: true });
    await expect(split).toBeChecked();
    await page.getByText("Split equally", { exact: true }).click();
    await expect(split).not.toBeChecked();
    await expect(first).toHaveValue("6.17");
    await expect(second).toHaveValue("6.17");
    await field.fill("20");
    await expect(split).not.toBeChecked();
    await expect(first).toHaveValue("6.17");
    await expect(second).toHaveValue("6.17");
    await split.press("Space");
    await expect(first).toHaveValue("10");
    await field.fill(value);
    await expect(split).toBeChecked();
    await expect(review).toBeDisabled();
    await page.locator("#payee-1").fill(recipient);
    await expect(page.getByRole("alert").filter({ hasText: "Combine amounts" })).toBeVisible();
    await page.locator("#payee-1").fill("0xb06a00000000000000000000000000000000dac2");
    await second.fill("3.83");
    await second.blur();
    await expect(field).toHaveValue("10");
    await expect(review).toBeEnabled();
    await expect(split).not.toBeChecked();
    await field.fill("15");
    await expect(split).not.toBeChecked();
    await expect(first).toHaveValue("6.17");
    await expect(second).toHaveValue("3.83");
    await expect(review).toBeDisabled();
    await field.fill("10");
    await expect(review).toBeEnabled();
    await page.getByText("Split equally", { exact: true }).click();
    await expect(split).toBeChecked();
    await expect(first).toHaveValue("5");
    await button("Add recipient").click();
    await expect(first).toHaveValue("3.333334");
    await save("RemoveRecipient");
    for (let i = 0; i < 3; i++) {
      const address = await page.locator("#payee-" + i).boundingBox();
      const remove = await button("Remove recipient " + (i + 1)).boundingBox();
      expect(remove.x).toBeGreaterThan(address.x + address.width);
      expect(remove.y + remove.height / 2).toBeCloseTo(address.y + address.height / 2, 0);
    }
    const removeThird = button("Remove recipient 3");
    const background = await removeThird.evaluate(node => getComputedStyle(node).backgroundColor);
    const red = await removeThird.evaluate(node => {
      const probe = document.createElement("span");
      probe.style.color = "var(--chakra-colors-chart-negative)";
      node.append(probe);
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    });
    await removeThird.hover();
    await expect(removeThird.locator("svg")).toHaveCSS("color", red);
    await expect(removeThird).toHaveCSS("background-color", background);
    await removeThird.click();
    await expect(second).toHaveValue("5");
    await field.fill("2469.123456");
    await field.blur();
    await expect(page.getByText("$1,234.56", { exact: true })).toHaveCount(2);
    await page.locator("[data-screen-scroll-owner]").evaluate(node => node.scrollTop = 0);
    await save("Recipients");
    await review.click();
    await expect(button("Confirm send")).toBeEnabled();
    const confirmation = page.locator("[data-screen-scroll-owner]:visible");
    await expect(confirmation.getByText("2 recipients", { exact: true })).toBeVisible();
    for (const index of [1, 2]) {
      await expect(confirmation.getByLabel("Recipient " + index, { exact: true })).toHaveText(index + ".");
    }
    await expect(confirmation.getByText("Treasury recipient", { exact: true })).toBeVisible();
    await expect(confirmation.getByText("2,469.123456", { exact: true })).toBeVisible();
    await expect(confirmation.getByText("1,234.561728 USDC", { exact: true })).toHaveCount(2);
    await expect(confirmation.getByText("$1,234.56", { exact: true })).toHaveCount(2);
    await save("DistributionReview");
    await button("Edit").click();
    await expect(second).toHaveValue("1234.561728");
    await expect(review).toBeEnabled();
    const openImport = button("Import recipients");
    await openImport.click();
    const list = page.getByRole("textbox", { name: "Recipients and amounts" });
    await expect(list).toBeFocused();
    await save("ImportRecipients");
    await list.fill("broken line");
    await expect(button("Save")).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(second).toHaveValue("1234.561728");
    await openImport.click();
    await list.fill(`0x314ab97b76e39d63c78d5c86c2daf8eaa306b182 3.141592
apoorv.eth,2.7182
0x141ca95b6177615fb1417cf70e930e102bf8f584=1.41421`);
    await expect(page.getByText("3 recipients · 7.274002 USDC")).toBeVisible();
    await button("Save").click();
    await expect(field).toHaveValue("7.274002");
    await expect(split).not.toBeChecked();
    await expect(first).toHaveValue("3.141592");
    await expect(second).toHaveValue("2.7182");
    await expect(page.getByLabel("Recipient 3 amount")).toHaveValue("1.41421");
    await expect(page.getByRole("combobox").nth(1)).toHaveValue("apoorv.eth");
    await openImport.click();
    await list.fill(recipient + " 1.25\n0xb06a00000000000000000000000000000000dac2=2");
    await button("Save").click();
    await expect(field).toHaveValue("3.25");
    await expect(page.getByLabel("Recipient 3 amount")).toHaveCount(0);
    await expect(review).toBeEnabled();
    await review.click();
    await expect(button("Confirm send")).toBeEnabled();
    await expect(confirmation.getByText("1.25 USDC", { exact: true })).toBeVisible();
    await expect(confirmation.getByText("2 USDC", { exact: true })).toBeVisible();
    await button("Edit").click();
    await button("Go back").click();
    await expect(field).toHaveValue(value);
    await expect(page.locator("#send-recipient")).toHaveValue(recipient);
    const network = name => button("Change network, currently " + name);
    const chainRow = name => page.locator("button[aria-pressed]").filter({ has: page.getByText(name, { exact: true }) });
    const search = page.getByLabel("Search tokens by name, symbol or address", { exact: true });
    await network("Base").click();
    await button("Back").click();
    await expect(field).toHaveValue(value);
    await network("Base").click();
    await chainRow("Ethereum").click();
    await expect(search).toBeFocused();
    await page.getByRole("banner").getByRole("button", { name: "Change network, currently Ethereum" }).click();
    await chainRow("Base").click();
    await expect(search).toBeFocused();
    await button(/USDC.*5,321\.12/s).first().click();
    await button("Multiple").click();
    await network("Base").click();
    await chainRow("Ethereum").click();
    await expect(search).toBeFocused();
    await button("Back").click();
    await expect(network("Ethereum")).toBeVisible();
    await expect(split).toBeChecked();
  }
}

async function snapshot(browser, dist, item, run, profile, matrix) {
  const { width, height, theme, frame } = profile;
  const paired = matrix && ["send", "swap"].includes(item.id);
  const images = [];
  const page = await browser.newPage({
    viewport: { width, height }, serviceWorkers: "block", timezoneId: "UTC", locale: "en-US",
  });
  const errors = [];
  page.setDefaultTimeout(10000);
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (/^\[PreviewChrome\] Unknown|Blocked aria-hidden/i.test(message.text())) errors.push(message.text());
  });
  try {
    await page.clock.setFixedTime(new Date("2026-07-09T12:05:00Z"));
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin !== "https://walletchan.invalid") return route.abort();
      const path = url.pathname.startsWith("/preview/") ? "preview.html" : url.pathname.slice(1);
      const file = resolve(dist, decodeURIComponent(path));
      if (!file.startsWith(dist + sep) || !(await stat(file).catch(() => null))?.isFile())
        return route.abort();
      return route.fulfill({ path: file });
    });
    const query = new URLSearchParams({
      scenario: item.scenario, theme, wallet: "privateKey", frame, canvas: "1",
    });
    if (paired) query.set("flow", "multiple");
    await page.goto("https://walletchan.invalid/preview/" + item.route + "?" + query);
    await page.locator("#preview-root").filter({hasText: /\S/}).waitFor();
    if (item.route === "swap") {
      const review = page.getByRole("button", {name: item.action || "Review swap", exact: true});
      await expect(review).toBeEnabled();
      if (item.action) {
        await review.click();
        await page.getByText("Signing with", {exact: true}).first().waitFor();
      }
    }
    async function save(state) {
      const name = matrix ? [item.id, theme, width, state].filter(Boolean).join("-") : item.id;
      const file = join(run, name + ".png");
      await page.mouse.move(1, 1);
      await inspect(page, item, file);
      if (paired && item.id === "send" && state !== "DistributionReview" && state !== "ImportRecipients") await checkSendFooter(page);
      images.push({ file, state, theme, frame });
    }
    if (item.driver) {
      const { review } = await import("./" + item.driver);
      await review(page, save);
    } else if (paired) await reviewForm(page, item.id, save);
    else await save("");
    if (item.id === "tx-approval" && !matrix) {
      const button = name => page.getByRole("button", { name, exact: true });
      await button("Add note").click();
      const note = page.getByRole("textbox", { name: "Transaction note" });
      await expect(note).toBeFocused();
      await expect(button("Save")).toBeDisabled();
      await note.fill("Lunch");
      await button("Save").click();
      await button("Edit note").click();
      await expect(note).toHaveValue("Lunch");
      await note.fill("Changed");
      await button("Cancel").click();
      await button("Edit note").click();
      await expect(note).toHaveValue("Lunch");
      await page.keyboard.press("Escape");
      await expect(note).toHaveCount(0);
    }
    if (item.id === "swap" && !matrix) {
      const button = name => page.getByRole("button", { name, exact: true });
      const amount = page.getByRole("textbox", { name: "Amount to pay", exact: true });
      await checkRankTooltip(page);
      await button("View fee tiers").click();
      await button("Stake $WCHAN").click();
      await expect(page.getByText("Stake WCHAN", { exact: true }).first()).toBeVisible();
      await checkRankTooltip(page);
      await button("View fee tiers").click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await expect(button("Stake $WCHAN")).toHaveCount(0);
      await button("Close fee tiers").click();
      await button("Go back").click();
      await expect(amount).toHaveValue("");
      await button("View fee tiers").click();
      await button("Stake $WCHAN").click();
      await button("Buy WCHAN").click();
      await expect(amount).toHaveValue("");
      await expect(page.getByRole("group", { name: "You pay" })).toContainText("ETH");
      await expect(page.getByRole("group", { name: "You receive" })).toContainText("WCHAN");
      await expect(button("Change network, currently Base")).toHaveCount(2);
    }
    if (errors.length) throw Error(errors.join("\n"));
    return images;
  } catch (error) {
    throw Error([item.id, theme, width, error.message].join(" — "), {cause: error});
  } finally { await page.close(); }
}

export async function capture(items, out, matrix = false) {
  const dist = await mkdtemp(join(tmpdir(), "walletchan-preview-"));
  let browser;
  try {
    await bundle(dist);
    browser = await chromium.launch({
      channel: process.env.PLAYWRIGHT_CHANNEL || "chrome",
    });
    const results = new Map();
    const run = await mkdtemp(join(out, "capture-"));
    for (const item of items) {
      const images = [];
      const frames = item.driver ? [
        { ...popup, width: 320, height: 568, frame: "fullscreen" },
        { ...popup, width: 1024, height: 840, frame: "fullscreen" },
        { ...popup, theme: "bauhaus", frame: "fullscreen" },
      ] : matrix ? profiles : [popup];
      for (const profile of frames) {
        if (item.route === "onboarding" && profile.theme !== "midnight") continue;
        images.push(...await snapshot(browser, dist, item, run, profile, matrix));
      }
      results.set(item.id, images);
    }
    return results;
  } finally {
    await browser?.close();
    await rm(dist, { recursive: true, force: true });
  }
}
