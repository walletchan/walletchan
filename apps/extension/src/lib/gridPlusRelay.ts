import { classifyPrivateNetworkHostname } from "./privateNetworkPolicy";

/** Empty selects the build default. Never turn a malformed custom URL into a cloud request. */
export function normalizeGridPlusRelay(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  const invalid = new Error("Enter a relay URL without credentials, query strings or fragments.");
  if (typeof value !== "string" || value.length > 512) throw invalid;
  const raw = value.trim();
  if (!raw) return undefined;
  if (!/^https?:\/\/[^/]/i.test(raw) || /[\\\s?#@\p{Cc}]/u.test(raw)) throw invalid;
  let url: URL;
  try { url = new URL(raw); } catch { throw invalid; }
  if (url.username || url.password) throw invalid;
  if (url.protocol === "http:" && !classifyPrivateNetworkHostname(url.hostname)) {
    throw new Error("Use HTTPS for relays outside your local network.");
  }
  const normalized = url.href.replace(/\/+$/, "");
  if (normalized.length > 512) throw invalid;
  return normalized;
}
