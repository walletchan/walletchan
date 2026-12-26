// Storage identifiers and display rules shared with content scripts without loading RPC clients.
export function ensIdentityKey(address: string, chainId = 1): string {
  return `${chainId}:${address.toLowerCase()}`;
}

export const ENS_IDENTITY_CACHE_KEY = "ensIdentityCache";

/**
 * Unicode characters that must NEVER appear in a name we render to the user:
 *  - C0/C1 control chars (break rendering)
 *  - Zero-width / invisible marks (hide content inside a name)
 *  - BiDi overrides + isolates (reverse displayed text — U+202E "Trojan Source")
 *  - Line/paragraph separators (split the rendered name across lines)
 *  - Object Replacement Character (placeholder for missing glyphs)
 *
 * Any resolved name (ENS / Basename / Wei / Gwei / Mega) containing one of these is
 * treated as hostile and discarded. We do NOT try to clean / repair the name —
 * showing a partial name is worse than showing the raw address.
 */
// Written with \u escape sequences only — the literal characters would
// themselves render the source file dangerously (U+202E reverses surrounding
// text; U+2028 terminates lines from a JS lexer's perspective). Do not edit
// this regex by pasting the raw characters.
const HAZARDOUS_NAME_CHARS_RE =
// eslint-disable-next-line no-control-regex
  /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2028\u2029\u2066-\u2069\uFEFF\uFFFC]/;

const PRINTABLE_ASCII_RE = /^[\x21-\x7e]+$/;

/**
 * Sanitize an address-to-name resolution result for display.
 *
 * Returns:
 *  - `null` if the name is empty, exceeds DNS length (253), or contains
 *    hazardous Unicode. Callers fall back to showing the raw address.
 *  - the ASCII / IDN-encoded ("xn--…") form if the name contained non-ASCII
 *    characters. This forces visually-confusable Unicode (Cyrillic 'а' that
 *    looks like Latin 'a', etc.) to render as its unambiguous punycode label
 *    so users can tell at a glance that the name is not pure-ASCII.
 *  - the name unchanged when it's already pure printable ASCII.
 *
 * Defense against reverse-resolution spoofing. An attacker who owns
 * `apple‐.eth` (with a combining mark) or a Cyrillic-Latin homoglyph name
 * can register it cheaply on ENS/Basenames/WNS/GNS/Mega and dangle it on a vanity
 * address; if a victim ever transacts with that address, the reverse lookup
 * decorates every future confirmation surface with a trusted-looking name.
 * Hard-rejecting hazardous chars and forcing punycode for non-ASCII names
 * closes both vectors without engineering full Unicode-confusable detection.
 */
export function sanitizeResolvedName(name: string | null | undefined): string | null {
  if (!name || typeof name !== "string") return null;
  if (name.length === 0 || name.length > 253) return null;
  if (HAZARDOUS_NAME_CHARS_RE.test(name)) return null;
  // Pure printable-ASCII fast path — the common case for ENS/Basenames.
  if (PRINTABLE_ASCII_RE.test(name)) return name;
  // Any non-ASCII name is forced through the URL parser's IDN encoder; the
  // resulting hostname is the canonical punycode form. If encoding fails or
  // the result is itself non-ASCII (shouldn't happen with a conforming URL
  // parser), refuse to display.
  try {
    const ascii = new URL(`http://${name}/`).hostname;
    if (ascii && PRINTABLE_ASCII_RE.test(ascii)) return ascii;
    return null;
  } catch {
    return null;
  }
}
