import { arrayBufferToBase64 } from "../chrome/cryptography/base64";

const MAX_FAVICON_PAGE_URL_CHARS = 2_048;

/** This validates a browser-cache key, never a remote fetch destination. */
export function isAllowedBrowserFaviconPageUrl(rawPageUrl: string): boolean {
  if (!rawPageUrl || rawPageUrl.length > MAX_FAVICON_PAGE_URL_CHARS) return false;
  try {
    const page = new URL(rawPageUrl);
    return ["http:", "https:"].includes(page.protocol) &&
      !!page.hostname && !page.username && !page.password;
  } catch {
    return false;
  }
}

export function buildBrowserFaviconUrl(
  rawPageUrl: string,
  extensionRoot?: string,
): string | undefined {
  if (!isAllowedBrowserFaviconPageUrl(rawPageUrl)) return undefined;
  const root = extensionRoot ?? (
    typeof chrome !== "undefined" && chrome.runtime?.getURL
      ? chrome.runtime.getURL("/") : undefined
  );
  if (!root || !root.startsWith("chrome-extension://")) return undefined;
  const page = new URL(rawPageUrl);
  const faviconUrl = new URL("_favicon/", root);
  faviconUrl.searchParams.set("pageUrl", page.href);
  faviconUrl.searchParams.set("size", "64");
  return faviconUrl.href;
}

/** Chromium can return its default globe for a cache miss. */
export function browserFaviconForHostname(hostname: string): string | undefined {
  if (!hostname || /[/?#@\\]/u.test(hostname)) return undefined;
  return buildBrowserFaviconUrl(`https://${hostname}/`);
}

async function readLocalIcon(url: string): Promise<string | undefined> {
  const response = await fetch(url, { redirect: "error", credentials: "omit" });
  if (!response.ok) return;
  const data = await response.arrayBuffer();
  const bytes = new Uint8Array(data);
  if (bytes.length > 128 * 1024 ||
      ![137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => bytes[i] === byte)) return;
  return "data:image/png;base64," + arrayBufferToBase64(data);
}

let pendingDefault: Promise<string | undefined> | undefined;

/** Compare with a guaranteed cache miss at the same size and browser theme.
 * Both URLs resolve inside this extension, never at the provider. */
export async function cachedSiteFavicon(hostname: string): Promise<string | undefined> {
  const icon = browserFaviconForHostname(hostname);
  const missing = browserFaviconForHostname("walletchan-missing.invalid");
  if (!icon || !missing) return;
  try {
    pendingDefault ??= readLocalIcon(missing).finally(() => { pendingDefault = undefined; });
    const [src, placeholder] = await Promise.all([readLocalIcon(icon), pendingDefault]);
    return placeholder && src !== placeholder ? src : undefined;
  } catch {
    return undefined;
  }
}
