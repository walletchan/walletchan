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
  }
  await page.screenshot({ path: output, animations: "disabled" });
  const action = {
    send: "Review send", swap: "Review swap", "swap-review": "Confirm Swap",
    "batch-swap": "Confirm", "tx-approval": "Confirm", "tx-fees": "Confirm", signature: "Sign",
  }[item.id];
  if (action) await checkBrandAction(page.getByRole("button", { name: action, exact: true }));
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
      if (paired && item.id === "send") await checkSendFooter(page);
      images.push({ file, state, theme, frame });
    }
    if (item.driver) {
      const { review } = await import("./" + item.driver);
      await review(page, save);
    } else if (paired) await reviewForm(page, item.id, save);
    else await save("");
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
