export function normalizeName(name: string): string {
  const lower = name.toLowerCase().replace(/\.$/, "");
  const rawAddressLabel = lower.match(/^(0x[a-f0-9]{40})\.eth$/);
  if (rawAddressLabel?.[1]) return rawAddressLabel[1];
  return lower;
}
