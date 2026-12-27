// Run against an unpacked build in a disposable, offline Chromium profile.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium, expect } from "@playwright/test";

const build = fileURLToPath(new URL("../build", import.meta.url));
const context = await chromium.launchPersistentContext("", {
  channel: "chromium", headless: true,
  args: ["--host-resolver-rules=MAP * ~NOTFOUND", "--disable-extensions-except=" + build, "--load-extension=" + build],
});
const owner = "0x" + "ab".repeat(20);
const friend = "0x" + "cd".repeat(20);
const row = `<a href="/address/${owner}">0xab…ab</a>`;
const unexpected = [];
try {
  await context.route("**/*", (route) => {
    const request = route.request();
    if (request.url().startsWith("chrome-extension:")) return route.continue();
    if (request.isNavigationRequest()) return route.fulfill({
      contentType: "text/html; charset=utf-8",
      body: `<!doctype html><main>${row}<span id="mainaddress">${friend}</span>
        <a href="/token/${owner}?a=${friend}">Known token</a>
        <a id="usdc" href="/token/0x833589fcd6edb6e08f4c7c32d4f71b54bda02913?a=${friend}">USDC (USDC)</a>
        <a href="/tx/${owner}abc">Hash</a></main>`,
    });
    // Block the independent domain reputation refresh on worker startup.
    if (["/v1/snapshots/phishing", "/v1/snapshots/directory"].includes(new URL(request.url()).pathname)) return route.abort();
    if (!request.url().endsWith("/favicon.ico")) unexpected.push(request.url());
    return route.abort();
  });
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
  const set = (data) => worker.evaluate((values) => chrome.storage.local.set(values), data);
  await set({
    accounts: [{ address: owner, displayName: "My account", type: "impersonator", id: "test" }],
    addressContacts: [{ address: friend, label: "My friend" }],
  });
  const page = await context.newPage();
  const badges = page.locator("main > span:empty");
  await page.goto("https://etherscan.io/");
  // An absent preference enables labels on first load.
  await expect(badges).toHaveCount(3);
  await expect(badges.first()).toBeVisible();
  assert.equal(await page.evaluate(() => document.body.innerHTML.includes("My friend")), false);
  const cdp = await context.newCDPSession(page);
  const snapshot = async () => (await cdp.send("Accessibility.getFullAXTree")).nodes.filter(node => node.role.value === "StaticText").map(node => node.name?.value).join(" ");
  const logos = async () => (await cdp.send("Accessibility.getFullAXTree")).nodes
    .filter(node => node.role.value === "image" && node.name?.value === "WalletChan");
  // Read computed colors through Chromium without opening the closed shadow roots.
  const badgeColors = async () => {
    const { documents, strings } = await cdp.send("DOMSnapshot.captureSnapshot", {
      computedStyles: ["background-color"],
    });
    const { layout, nodes } = documents[0];
    return layout.nodeIndex.flatMap((node, i) => {
      const attributes = nodes.attributes[node].map(index => strings[index]);
      return attributes.includes("WalletChan · My account") ? [strings[layout.styles[i][0]]] : [];
    });
  };
  const light = "rgb(255, 204, 102)";
  const dark = "rgb(245, 158, 11)";
  for (const [attribute, theme, color] of [
    ["data-bs-theme", "light", light], ["data-bs-theme", "dim", dark],
    ["data-bs-theme", "dark", dark], ["class", "dark", dark],
    ["data-theme", "dark", dark], ["data-bs-theme", "light", light],
  ]) {
    await page.evaluate(([key, value]) => {
      const html = document.documentElement;
      for (const name of ["data-bs-theme", "data-theme", "class"]) html.removeAttribute(name);
      html.setAttribute(key, value);
    }, [attribute, theme]);
    await expect.poll(badgeColors).toEqual([color, color]);
  }
  await expect.poll(logos).toHaveLength(3);
  await expect.poll(async () => (await snapshot()).match(/My account/g) ?? []).toHaveLength(2);
  await expect.poll(snapshot).toContain("My friend");
  await expect(page.locator("#usdc + span:empty")).toHaveCount(0);
  await set({ addressContacts: [{ address: friend, label: "Renamed" }] });
  await expect.poll(snapshot).toContain("Renamed");
  await page.locator("a").first().evaluate(el => el.href = "/address/unknown");
  await expect(badges).toHaveCount(2);
  await page.locator("main").evaluate((el, row) => el.insertAdjacentHTML("beforeend", row), row);
  await expect(badges).toHaveCount(3);
  await page.evaluate(() => {
    const frame = document.createElement("iframe");
    frame.src = "/tokentxns";
    document.body.append(frame);
  });
  await expect(page.frameLocator("iframe").locator("main > span:empty")).toHaveCount(3);
  for (const path of [`etherscan.io/address/${owner}`, "basescan.org/tokentxns", "arbiscan.io/tx/" + owner + "ab".repeat(12)]) {
    await page.goto("https://" + path);
    await expect(page.locator("#usdc + span:empty")).toHaveCount(0);
    await expect(badges).toHaveCount(3);
  }
  for (const host of ["basescan.org", "etherscan.io", "arbiscan.io", "bscscan.com"]) {
    await page.goto(`https://${host}/token/${owner}?a=${friend}`);
    await page.locator("main").evaluate((el, [token, holder]) => {
      el.innerHTML = `<nav class="navbar"><a class="dropdown-item" href="/token/${token}#balances#flow">Token Flow Visualizer</a></nav>
        <div class="badge"><span class="hash-tag text-truncate" title="Filtered by Address">${holder}</span><button>Clear</button></div>
        <span class="hash-tag">0xab…ab</span><code><span class="hash-tag">${holder}</span></code>
        <a href="/token/${token}?a=${holder}">Known token</a>`;
    }, [owner, friend]);
    await expect(page.locator(".badge .hash-tag + span:empty + button")).toBeVisible();
    await expect(page.locator("main span:empty")).toHaveCount(2);
    await expect.poll(snapshot).toContain("Renamed");
    await page.locator(".badge .hash-tag").evaluate(el => el.textContent = "0x" + "11".repeat(20));
    await expect(page.locator(".badge span:empty")).toHaveCount(0);
    await expect(page.locator("main > a + span:empty")).toBeVisible();
    for (const [tab, path] of [["balances", "generic-tokenholders2"], ["transactions", "generic-tokentxns2"]]) {
      await page.goto(`https://${host}/token/${owner}#${tab}`);
      await page.evaluate(path => {
        const frame = document.createElement("iframe");
        frame.src = "/token/" + path;
        document.body.append(frame);
      }, path);
      const frame = page.frameLocator("iframe");
      await frame.locator("main").evaluate((el, [token, participant, tab]) => {
        const prefix = tab === "balances" ? "/token/" : "";
        const cell = address => `<td><span><a target="_parent" href="${prefix}${token}?a=${address}">Trader</a></span>
          <a class="js-clipboard" data-clipboard-text="${address}">Copy</a></td>`;
        el.innerHTML = `<table><tr>${cell(participant)}${cell("0x" + "11".repeat(20))}
          <td><a href="/token/${token}?a=${participant}#analytics">Analytics</a></td></tr></table>`;
      }, [owner, friend, tab]);
      // Even a saved contract must never label an unknown participant.
      await expect(frame.locator("td span:empty")).toHaveCount(1);
      await expect(frame.locator("td:first-child a + span:empty")).toBeVisible();
      await frame.locator("td:first-child a[target]").evaluate(el => el.href = el.href.replace(/a=.*/, "a=0x" + "22".repeat(20)));
      await expect(frame.locator("td span:empty")).toHaveCount(0);
      await page.locator("iframe").evaluate(el => el.remove());
    }
  }
  await page.goto(`https://basescan.org/address/${owner}`);
  for (const path of ["address-nft-transfers", "address-crosschaintx", "nft-transfers", "unrelated-table"]) {
    await page.evaluate(path => {
      const frame = document.createElement("iframe");
      frame.src = "/" + path;
      document.body.append(frame);
    }, path);
    const frame = page.frameLocator("iframe");
    await frame.locator("main").evaluate((el, address) => {
      const copy = `<a class="js-clipboard" data-clipboard-text="${address}">Copy</a>`;
      el.innerHTML = `<table><tr>
        <td><strong>profile.eth</strong>${copy}</td>
        <td><a href="https://arbiscan.io/address/${address}">Recipient</a>${copy}</td>
        <td><a href="https://optimistic.etherscan.io/address/${address}">Other chain</a></td>
        <td><a href="https://arbiscan.io.example.org/address/${address}">Unrelated</a></td>
        <td><a href="https://arbiscan.io/token/${address}?a=${address}">Token</a></td>
      </tr></table>`;
    }, owner);
    await expect(frame.locator("td span:empty")).toHaveCount(3);
    await expect(frame.locator("td span:empty + .js-clipboard")).toHaveCount(2);
    await expect(frame.locator("td a + span:empty")).toHaveCount(2);
    await frame.locator(".js-clipboard").first().evaluate(el => el.dataset.clipboardText = "invalid");
    await expect(frame.locator("td span:empty")).toHaveCount(2);
    // BaseScan NFT rows use an unlinked name and a sibling copy control.
    await frame.locator("main").evaluate((el, [sender, recipient]) => {
      el.innerHTML = `<table><tbody><tr class="odd">
        <td><a href="tx/${sender}abcd">Tx</a><a class="js-clipboard" data-clipboard-text="${sender}abcd">Copy</a></td>
        <td data-highlight-bound="1"><div class="d-flex align-items-center gap-1 group">
          <a class="hash-tag text-truncate" href="/address/${sender}#nfttransfers"><span>Sender</span></a>
          <a class="js-clipboard" href="javascript:;" data-clipboard-text="${sender}"><i id="linkIcon_f0"></i></a>
        </div></td><td>IN</td>
        <td data-highlight-bound="1"><div class="d-flex align-items-center gap-1 group">
          <span class="hash-tag text-truncate" data-uid="3"><span data-bs-toggle="tooltip"><img class="filter-grayscale">profile.eth</span></span>
          <a class="js-clipboard" href="javascript:;" data-clipboard-text="${recipient}"><i id="linkIcon_t0"></i></a>
        </div></td>
        <td><a href="/nft/${recipient}/249913"><span class="hash-tag">Collectible</span></a></td>
      </tr></tbody></table>`;
    }, [friend, owner]);
    await expect(frame.locator("td span:empty")).toHaveCount(2);
    await expect(frame.locator("td .hash-tag + span:empty + .js-clipboard")).toHaveCount(2);
    await expect(frame.locator("td:has(#linkIcon_t0) span:empty")).toBeVisible();
    await frame.locator("td .js-clipboard:has(#linkIcon_t0)").evaluate(el => el.removeAttribute("data-clipboard-text"));
    await expect(frame.locator("td span:empty")).toHaveCount(1);
    await page.locator("iframe").evaluate(el => el.remove());
  }
  await page.goto(`https://etherscan.io/address/${owner}`);
  await page.locator("main").evaluate((el, address) => {
    el.innerHTML = `<h1>Address <span id="mainaddress">${address}</span></h1>
      <section id="ContentPlaceHolder1_divSummary">
        <div class="d-flex">
          <div class="d-flex flex-wrap align-items-center gap-1" id="tags">
            <a href="#authlist7702">Authority</a>
            <div id="divDelegatedAddress">Delegated to: MetaMask</div>
            <div id="ContentPlaceHolder1_divLabels"></div>
          </div>
          <div id="ContentPlaceHolder1_moreoptionsdiv"></div>
        </div>
      </section>
      <a href="#transactions">Transactions</a>`;
  }, owner);
  await expect(page.locator("#ContentPlaceHolder1_divLabels + span:empty:last-child")).toBeVisible();
  await expect.poll(logos).toHaveLength(1);
  await expect(page.locator("h1 span:empty, main > span:empty")).toHaveCount(0);
  await page.locator("#tags").evaluate(el => el.insertAdjacentHTML("beforeend", "<b>Late tag</b>"));
  await expect(page.locator("#tags > b + span:empty:last-child")).toBeVisible();
  await expect.poll(logos).toHaveLength(1);
  // Internal transactions can render a second highlight around a tooltip after load.
  await page.locator("main").evaluate((el, [owner, friend]) => {
    el.innerHTML = `<table id="internaltx"><tbody>
      <tr><td><a href="/address/${friend}">Sender</a></td>
        <td id="incoming"><span><span title="${owner}">Recipient</span></span></td></tr>
      <tr><td><span data-highlight-target="${owner}">Sender</span></td>
        <td><a href="/address/${owner}">Recipient</a></td></tr>
    </tbody></table>`;
  }, [owner, friend]);
  const cells = page.locator("#internaltx td");
  const badgeCounts = () => cells.evaluateAll(items => items.map(cell => cell.querySelectorAll("span:empty").length));
  await expect.poll(badgeCounts).toEqual([1, 1, 1, 1]);
  await page.locator("#incoming > span").first().evaluate((el, address) => {
    el.dataset.highlightTarget = address;
  }, owner);
  await expect(page.locator("#incoming > span:empty")).toBeVisible();
  await expect.poll(badgeCounts).toEqual([1, 1, 1, 1]);
  await page.locator("#incoming").evaluate((el, [owner, friend]) => {
    el.insertAdjacentHTML("beforeend", `<span title="${owner}">Duplicate</span><a href="/address/${friend}">Other</a>`);
  }, [owner, friend]);
  await expect.poll(badgeCounts).toEqual([1, 2, 1, 1]);
  // The current account's ENS name is plain text in both transaction tabs.
  await page.locator("main").evaluate((el, address) => {
    const cell = `<td><span class="hash-tag text-truncate" data-bs-title="profile.eth&lt;br/&gt;(${address})">profile.eth</span>
      <a class="js-clipboard" data-clipboard-text="${address}">Copy</a></td>`;
    el.innerHTML = `<table id="transactions"><tbody><tr>${cell}${cell}</tr></tbody></table>
      <table id="internaltx"><tbody><tr><td><span class="hash-tag" title="Mentioned ${address}">Other</span></td>${cell}</tr></tbody></table>`;
  }, owner);
  await expect(page.locator("td .hash-tag + span:empty + .js-clipboard")).toHaveCount(3);
  await expect.poll(async () => (await snapshot()).match(/My account/g) ?? []).toHaveLength(3);
  await expect.poll(badgeCounts).toEqual([0, 1]);
  await page.locator("#internaltx .hash-tag").last().evaluate((el, friend) => {
    el.dataset.bsTitle = `other.eth<br/>(${friend})`;
  }, friend);
  await expect.poll(snapshot).toContain("Renamed");
  await expect.poll(badgeCounts).toEqual([0, 1]);
  await page.goto("https://basescan.org/tokentxns");
  await expect(badges).toHaveCount(3);
  await set({ addressContacts: [] });
  await expect(badges).toHaveCount(2);
  // BaseScan uses the cached mainnet account profile, never an unrelated page address.
  const profile = { name: "wallet.eth", avatar: null, resolvedAt: 1 };
  const cache = {
    [`1:${owner}`]: profile,
    [`8453:${owner}`]: { ...profile, name: "other.eth" },
    [`1:${friend}`]: { ...profile, name: "outsider.eth" },
  };
  const account = { id: "test", type: "impersonator", address: owner };
  await set({ ensIdentityCache: cache, accounts: [account] });
  await expect.poll(async () => (await snapshot()).match(/wallet\.eth/g) ?? []).toHaveLength(2);
  await expect(badges).toHaveCount(2);
  await set({ ensIdentityCache: { ...cache, [`1:${owner}`]: { ...profile, needsAvatar: true } } });
  await expect(badges).toHaveCount(0);
  await set({ ensIdentityCache: cache });
  await expect.poll(snapshot).toContain("wallet.eth");
  await set({ accounts: [{ ...account, displayName: "Personal" }] });
  await expect.poll(snapshot).toContain("Personal");
  await set({ addressContacts: [{ address: owner, label: "Saved contact" }] });
  await expect.poll(snapshot).toContain("Saved contact");
  await set({ accounts: [account], addressContacts: [], ensIdentityCache: {} });
  await expect(badges).toHaveCount(0);
  await set({ ensIdentityCache: cache });
  await expect.poll(snapshot).toContain("wallet.eth");
  await set({ explorerAddressLabelsEnabled: false });
  await expect(badges).toHaveCount(0);
  await page.reload();
  await page.waitForTimeout(300);
  await expect(badges).toHaveCount(0);
  await worker.evaluate(() => chrome.storage.local.remove("explorerAddressLabelsEnabled"));
  await expect(badges).toHaveCount(2);
  // Matching ENS names render once, inside their original link or tooltip.
  await page.locator("main").evaluate((el, address) => {
    el.innerHTML = `<table><tr>
      <td><a href="/address/${address}" id="linked"><img alt="ENS" width="13" height="13"><span>wallet.eth</span></a></td>
      <td><span class="hash-tag" data-bs-title="wallet.eth&lt;br/&gt;(${address})">wallet.eth</span></td>
      <td><span class="hash-tag"><img alt="ENS" width="13" height="13">wallet.eth</span>
        <button data-clipboard-text="${address}">Copy</button></td>
    </tr></table>`;
    el.querySelector("#linked").onclick = event => { event.preventDefault(); el.dataset.clicked = "yes"; };
  }, owner);
  const visibleNames = async () => (await snapshot()).match(/wallet\.eth/g)?.length ?? 0;
  await expect.poll(logos).toHaveLength(3);
  await expect.poll(visibleNames).toBe(3);
  await expect(page.locator("td img[alt=ENS]")).toHaveCount(2);
  await expect(page.getByText("Copy")).toHaveAttribute("data-clipboard-text", owner);
  await page.locator("#linked > span").click();
  await expect(page.locator("main")).toHaveAttribute("data-clicked", "yes");
  await set({ accounts: [{ ...account, displayName: "Personal" }] });
  await expect.poll(async () => (await snapshot()).match(/Personal/g) ?? []).toHaveLength(3);
  await expect.poll(visibleNames).toBe(3);
  await set({ accounts: [account] });
  await expect.poll(visibleNames).toBe(3);
  await expect(page.locator("td span:empty")).toHaveCount(0);
  await page.locator("#linked > span").evaluate(el => el.textContent = "other.eth");
  await expect.poll(snapshot).toContain("other.eth");
  await expect.poll(visibleNames).toBe(3);
  await set({ explorerAddressLabelsEnabled: false });
  await expect.poll(logos).toHaveLength(0);
  await expect.poll(visibleNames).toBe(2);
  await expect(page.locator("#linked")).toHaveText("other.eth");
  await expect(page.locator("td .hash-tag > span")).toHaveCount(0);
  await set({ explorerAddressLabelsEnabled: true });
  // Blockscout renders the current account without a link, even in tables.
  await set({ addressContacts: [{ address: friend, label: "Friend" }] });
  for (const site of ["eth.blockscout.com", "base.blockscout.com", "explorer.optimism.io", "robinhoodchain.blockscout.com"]) {
    await page.goto(`https://${site}/address/${owner}`);
    await page.locator("main").evaluate((el, [owner, friend]) => {
      el.innerHTML = `<div class="address-entity"><div><span>${owner}</span></div><button aria-label="copy">Copy</button></div>
        <a href="/address/${owner}?tab=txs">78,612</a>
        <table><tr><td><div class="address-entity" data-hash="${friend}">
          <a href="/address/${friend}"><span>0xb0...daC2</span></a><button aria-label="copy">Copy</button></div></td>
        <td><div class="address-entity address-entity_no-copy" data-hash="${owner}"><div>My public name</div></div></td></tr></table>`;
    }, [owner, friend]);
    await expect(page.locator(".address-entity > span:empty")).toHaveCount(3);
    await expect(page.locator(".address-entity > span:empty + button")).toHaveCount(2);
    await expect.poll(logos).toHaveLength(3);
    await page.locator(".address-entity_no-copy").evaluate(el => el.dataset.hash = "0x" + "00".repeat(20));
    await expect.poll(logos).toHaveLength(2);
    await expect(page.locator(".address-entity").first().locator(":scope > span:empty")).toBeVisible();
  }
  // Blockscout combines both participants in one table cell.
  for (const tab of ["txs", "token_transfers"]) {
    await page.goto(`https://eth.blockscout.com/address/${owner}?tab=${tab}`);
    await page.locator("main").evaluate((el, [owner, friend]) => {
      const participant = `<div class="address-entity" data-hash="${owner}">0xab…ab</div>`;
      el.innerHTML = `<div><h1 class="chakra-heading">Address details</h1>
        <div id="tags"><span>EOA</span><div id="meta-suites__address-tag"></div></div></div>
        <div id="full" class="address-entity"><span>${owner}</span><button aria-label="copy">Copy</button></div>
        <div id="tokens"><a href="/address/${owner}?tab=tokens"><svg></svg></a></div>
        <table><tr><td>${participant}${participant}</td></tr>
        <tr><td><div class="address-entity" data-hash="${friend}">
          <a style="display:inline-block;overflow:hidden;width:1ch" href="/address/${friend}">0xb0…daC2</a>
          <button aria-label="copy">Copy</button></div></td></tr></table>`;
    }, [owner, friend]);
    await expect(page.locator("#full > span:empty + button")).toBeVisible();
    await expect(page.locator("#full > span:empty")).toBeVisible();
    await expect(page.locator("#tags span:empty, #tokens span:empty")).toHaveCount(0);
    await expect(page.locator("tr:first-child .address-entity > span:empty")).toHaveCount(2);
    await page.locator("tr:last-child .address-entity > span:empty").click();
    await expect(page).toHaveURL(`https://eth.blockscout.com/address/${friend}`);
  }
  await page.goto("https://eth.blockscout.com.example.org/");
  await page.waitForTimeout(300);
  await expect(badges).toHaveCount(0);
  await page.goto("https://etherscan.io.example.org/");
  await page.waitForTimeout(300);
  await expect(badges).toHaveCount(0);
  assert.deepEqual(unexpected, []);
  console.log("Explorer address labels passed");
} finally {
  await context.close();
}
