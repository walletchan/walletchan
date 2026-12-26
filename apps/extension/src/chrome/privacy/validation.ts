export function exactKeys(value: object, expected: readonly string[]): boolean {
  const actual = Object.keys(value).sort();
  const sorted = [...expected].sort();
  return actual.length === sorted.length &&
    actual.every((key, index) => key === sorted[index]);
}

export function isExactObject(
  value: unknown,
  keys: readonly string[],
): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) &&
    exactKeys(value, keys);
}

const UINT = /^(?:0|[1-9]\d{0,79})$/;

export function parsePrivacyUint(value: unknown): bigint | null {
  if (typeof value !== "string" || !UINT.test(value)) return null;
  return BigInt(value);
}
