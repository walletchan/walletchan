/** Keep only bounded labels on the Activity header. */
export function tokenDisplayHints(hint?: { symbol?: string; decimals?: number }) {
  const symbol = typeof hint?.symbol === "string"
    ? hint.symbol.replace(/[\p{Cc}\p{Cf}]/gu, "").trim().slice(0, 24)
    : "";
  const decimals = hint?.decimals;
  return {
    ...(symbol && { symbol }),
    ...(typeof decimals === "number" && Number.isInteger(decimals) && decimals >= 0 && decimals <= 255
      ? { decimals } : {}),
  };
}
