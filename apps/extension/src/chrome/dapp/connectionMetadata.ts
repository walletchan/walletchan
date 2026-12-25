export function safeTitle(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const title = value.trim().slice(0, 120);
  return title || undefined;
}

export function safeFavicon(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 16_384) return null;
  if (/^https?:\/\//i.test(value)) return value;
  if (/^data:image\/(?:png|gif|webp|jpeg);base64,/i.test(value)) return value;
  return null;
}
