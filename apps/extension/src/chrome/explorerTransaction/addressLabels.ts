import { addressSummary, badgeLink } from "./addressPlacement";
import { ENS_IDENTITY_CACHE_KEY, ensIdentityKey, sanitizeResolvedName } from "@/lib/ensIdentityDisplay";
import { DARK_EXPLORER_HOST } from "./theme";
import { EXPLORER_LABEL_ORIGINS } from "@/constants/externalUrls";
import { EXPLORER_LABELS_KEY, getExplorerLabelsEnabled } from "@/lib/explorerEnhancementPreference";

const addressPattern = /^0x[\da-f]{40}$/i;
const copyControl = "td [data-clipboard-text]";
const candidates = [
  ".address-entity", "a[href]", ".hash-tag", copyControl, "#mainaddress", "#address", "#contractAddress",
  "span[title^='0x']", "span[data-bs-title^='0x']", "span[data-bs-original-title^='0x']",
  "[data-highlight-target^='0x']", "[data-highlight-value^='0x']", "[data-full-address^='0x']",
].join(",");

export function addressLabels(accounts: unknown, contacts: unknown, cache?: unknown) {
  const labels = new Map<string, string>();
  function add(rows: unknown, field: "label" | "displayName", impersonator = false) {
    if (!Array.isArray(rows)) return;
    for (const row of rows) {
      if (field === "displayName" && (row?.type === "impersonator") !== impersonator) continue;
      const address = row?.address;
      const name = row?.[field];
      if (typeof address !== "string" || !addressPattern.test(address) ||
          typeof name !== "string" || !name.trim() || /\p{Cc}/u.test(name)) continue;
      const key = address.toLowerCase();
      if (!labels.has(key)) labels.set(key, name.trim().slice(0, 128));
    }
  }
  add(contacts, "label");
  add(accounts, "displayName");
  add(accounts, "displayName", true);
  // Use the same L1 profile as the account picker, even on L2 explorers.
  // Complete stale profiles remain visible offline. Partial name hints are unverified.
  if (Array.isArray(accounts) && cache && typeof cache === "object") {
    for (const account of accounts) {
      const address = account?.address;
      if (typeof address !== "string" || !addressPattern.test(address)) continue;
      const key = address.toLowerCase();
      if (labels.has(key)) continue;
      const entry = (cache as Record<string, unknown>)[ensIdentityKey(key)];
      if (!entry || typeof entry !== "object" || !("name" in entry) ||
          typeof entry.name !== "string" || ("needsAvatar" in entry && entry.needsAvatar)) continue;
      const name = sanitizeResolvedName(entry.name);
      if (name) labels.set(key, name);
    }
  }
  return labels;
}

function readAddress(element: HTMLElement): string | undefined {
  if (element.closest("pre,code,textarea,[contenteditable]")) return;
  // A table may show only a name. Use the full address offered by its copy
  // control, regardless of the tab, frame URL or clipboard library.
  if (element.matches(copyControl)) {
    const address = element.dataset.clipboardText?.trim();
    return address && addressPattern.test(address) ? address.toLowerCase() : undefined;
  }
  if (element.closest("button,.js-clipboard")) return;
  // Blockscout uses the same wrapper for linked addresses, unlinked
  // participants and the full address next to the page's copy button.
  if (element.classList.contains("address-entity")) {
    const hash = element.dataset.hash;
    if (hash) return addressPattern.test(hash) ? hash.toLowerCase() : undefined;
    for (const span of element.querySelectorAll("span")) {
      const value = span.textContent?.trim();
      if (value && addressPattern.test(value)) return value.toLowerCase();
    }
  }
  if (element instanceof HTMLAnchorElement) {
    // Fragment controls like "Authority" inherit the current page's pathname.
    const href = element.getAttribute("href")?.trim();
    if (!href || /^[#?]/.test(href)) return;
    // Cross-chain rows link the recipient on the destination explorer.
    if (element.origin !== location.origin && !(
      EXPLORER_LABEL_ORIGINS.has(element.origin) && /^\/address\//i.test(element.pathname)
    )) return;
    const match = element.pathname.match(/^\/(?:address|token)\/(0x[\da-f]{40})\/?$/i);
    if (!match) return;
    // The navbar's Token Flow Visualizer links to a default token.
    if (element.hash === "#balances#flow" || element.closest("nav.navbar .dropdown-item")) return;
    // Icon-only shortcuts and tab navigation do not represent an address.
    if (!element.textContent?.trim() || (element.search && new URLSearchParams(element.search).has("tab")
      && !element.closest(".address-entity"))) return;
    // In Etherscan holder and transfer cells the link represents the participant.
    // Elsewhere the same URL labels the token, with ?a= only filtering its history.
    if (/^\/token\//i.test(element.pathname) && element.closest("td") &&
        /^\/token\/generic-(?:tokenholders|tokentxns)2\/?$/i.test(location.pathname)) {
      const participant = new URLSearchParams(element.search).get("a");
      if (participant !== null) {
        return !element.hash && addressPattern.test(participant) ? participant.toLowerCase() : undefined;
      }
    }
    return match[1].toLowerCase();
  }
  if (element.closest("a")) return;
  // Etherscan renders the current account as plain ENS text in transaction
  // tables. Its tooltip ends with a separate line containing the full address.
  if (element.matches("td .hash-tag")) {
    const tooltip = element.dataset.bsTitle || element.dataset.bsOriginalTitle || element.title;
    const match = tooltip.match(/(?:<br\s*\/?>|\n)\s*\((0x[\da-f]{40})\)\s*$/i);
    if (match) return match[1].toLowerCase();
  }
  for (const value of [
    element.dataset.fullAddress, element.dataset.highlightTarget, element.dataset.highlightValue,
    element.dataset.bsTitle, element.dataset.bsOriginalTitle, element.title, element.textContent?.trim(),
  ]) {
    if (value && addressPattern.test(value)) return value.toLowerCase();
  }
}

let badgeStyles: CSSStyleSheet | undefined;

function makeBadge(name: string, link?: HTMLAnchorElement) {
  const host = document.createElement("span");
  const root = host.attachShadow({ mode: "closed" });
  if (!badgeStyles) {
    badgeStyles = new CSSStyleSheet();
    badgeStyles.replaceSync(`
      :is(span, a) {
        all: initial; display: inline-flex; align-items: center; gap: 4px;
        vertical-align: middle; margin-inline-start: 5px; padding: 1px 6px 1px 3px;
        font: 600 12px/18px system-ui, sans-serif; border-radius: 5px;
        background: #FFCC66; color: #09090B; user-select: none;
      }
      a { cursor: pointer; }
      a:hover { text-decoration: underline; }
      a:focus-visible { outline: 2px solid currentColor; outline-offset: 1px; }
      ${DARK_EXPLORER_HOST} :is(span, a) { background: #F59E0B; }
      img { width: 16px; height: 16px; flex: none; }
      bdi { max-width: 15ch; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    `);
  }
  root.adoptedStyleSheets = [badgeStyles];
  const badge = document.createElement(link ? "a" : "span");
  if (link && badge instanceof HTMLAnchorElement) {
    badge.href = link.href;
    badge.target = link.target;
    badge.rel = "noopener";
  }
  badge.title = "WalletChan · " + name;
  const logo = document.createElement("img");
  logo.src = chrome.runtime.getURL("walletchan-icon.png");
  logo.alt = "WalletChan";
  logo.draggable = false;
  const label = document.createElement("bdi");
  label.textContent = name;
  badge.append(logo, label);
  root.append(badge);
  return host;
}

// Match a whole resolved name, never a suffix or a shortened address. In
// copy-only cells the explorer's name is the sibling before the copy button.
function matchingNameText(element: HTMLElement, name: string, host?: HTMLElement): Text | null {
  if (!/^[^\s.]+(?:\.[^\s.]+)+$/.test(name)) return null;
  let source: Element | null = element;
  if (element.matches(copyControl)) {
    source = element.previousElementSibling;
    if (source === host) source = host.previousElementSibling;
  }
  if (!source || source.textContent?.trim().toLowerCase() !== name.toLowerCase()) return null;
  const walker = document.createTreeWalker(source, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.textContent?.trim().toLowerCase() === name.toLowerCase()) return node as Text;
  }
  return null;
}

function removeBadge(host: HTMLElement) {
  // A closed shadow root without a slot hides the original name while mounted.
  // Unwrap the same text node so explorer edits and event handlers survive.
  host.replaceWith(...host.childNodes);
}

function observeAddresses(labels: Map<string, string>) {
  const mounted = new Map<HTMLElement, { host: HTMLElement; address: string; href?: string; target?: string }>();
  let pending = 0;
  const observer = new MutationObserver(() => {
    if (!pending) pending = window.setTimeout(render, 100);
  });

  function render() {
    pending = 0;
    observer.disconnect();
    const { heading, tagRow } = addressSummary();
    const pageAddress = tagRow && heading && readAddress(heading);
    function target(element: HTMLElement) {
      const address = readAddress(element);
      if (element !== heading && address === pageAddress && tagRow?.contains(element)) return;
      return address;
    }
    // A highlighted address can have multiple tooltip and highlight wrappers.
    // Choose once in DOM order, including when an outer wrapper is added later.
    const targets = new Map<HTMLElement, string>();
    const cellAddresses = new Map<HTMLTableCellElement, Set<string>>();
    for (const element of document.querySelectorAll<HTMLElement>(candidates)) {
      const address = target(element);
      if (!address) continue;
      const parent = element.parentElement?.closest<HTMLElement>(candidates);
      if (parent && targets.has(parent)) continue;
      const cell = element.closest(".address-entity") ? null : element.closest("td");
      if (cell) {
        const seen = cellAddresses.get(cell) ?? new Set<string>();
        // A copy control is only a fallback. A reused row may still have
        // the previous copy value after its link or tooltip has changed.
        if (seen.has(address) || (seen.size && element.matches(copyControl))) continue;
        seen.add(address);
        cellAddresses.set(cell, seen);
      }
      if (labels.has(address)) targets.set(element, address);
    }
    for (const [element, { host, address }] of mounted) {
      if (targets.get(element) !== address) {
        removeBadge(host);
        mounted.delete(element);
      }
    }
    for (const [element, address] of targets) {
      const name = labels.get(address)!;
      const existing = mounted.get(element);
      const previous = existing?.host;
      const tags = element === heading ? tagRow : null;
      const entity = element.classList.contains("address-entity") ? element : null;
      const copy = tags ? null : entity?.querySelector(':scope > button[aria-label="copy" i]') ?? null;
      const container = tags ?? entity;
      const text = tags ? null : matchingNameText(element, name, previous);
      const link = tags ? undefined : badgeLink(element, address, text);
      const before = element.matches(copyControl);
      if (previous) {
        const neighbor = container
          ? (copy ? copy.previousElementSibling : container.lastElementChild)
          : (before ? element.previousSibling : element.nextSibling);
        const inPlace = text ? text.parentNode === previous : !previous.hasChildNodes() && neighbor === previous;
        if (inPlace && existing.href === link?.href && existing.target === link?.target) continue;
        removeBadge(previous);
      }
      const host = makeBadge(name, link);
      if (text) {
        text.replaceWith(host);
        host.append(text);
      } else if (container) container.insertBefore(host, copy);
      else if (before) element.before(host);
      else element.after(host);
      mounted.set(element, { host, address, href: link?.href, target: link?.target });
    }
    observer.observe(document, {
      childList: true, subtree: true, characterData: true, attributes: true,
      attributeFilter: ["target", "data-hash", "data-clipboard-text", "data-full-address", "href", "id", "title", "data-highlight-target", "data-highlight-value", "data-bs-title", "data-bs-original-title"],
    });
  }
  render();
  return () => {
    observer.disconnect();
    window.clearTimeout(pending);
    for (const { host } of mounted.values()) removeBadge(host);
  };
}

export function startExplorerLabels() {
  if (!EXPLORER_LABEL_ORIGINS.has(location.origin)) return;
  // Explorer transfer tables can be same-origin subframes. Reject third-party embeds.
  try {
    if (window.top?.location.origin !== location.origin) return;
  } catch {
    return;
  }
  let revision = 0;
  let active = new Map<string, string>();
  let dispose: (() => void) | undefined;
  async function refresh() {
    const current = ++revision;
    const enabled = await getExplorerLabelsEnabled();
    if (current !== revision) return;
    if (!enabled) {
      dispose?.();
      dispose = undefined;
      active.clear();
      return;
    }
    const stored = await chrome.storage.local.get(["accounts", "addressContacts", ENS_IDENTITY_CACHE_KEY]);
    if (current !== revision) return;
    const labels = addressLabels(stored.accounts, stored.addressContacts, stored[ENS_IDENTITY_CACHE_KEY]);
    if (labels.size === active.size && [...labels].every(([key, name]) => active.get(key) === name)) return;
    dispose?.();
    active = labels;
    dispose = labels.size ? observeAddresses(labels) : undefined;
  }
  const reload = () => void refresh().catch(() => {});
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && (changes[EXPLORER_LABELS_KEY] || changes.accounts || changes.addressContacts || changes[ENS_IDENTITY_CACHE_KEY])) reload();
  });
  window.addEventListener("pageshow", (event) => { if (event.persisted) reload(); });
  reload();
}
