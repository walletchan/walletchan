/** Released Ethereum paths; no arbitrary device derivation from renderer input. */
export type GridPlusDerivationScheme = "standard" | "account" | "legacy";

export function gridPlusPath(scheme: GridPlusDerivationScheme, index: number): string {
  if (!Number.isSafeInteger(index) || index < 0 || index > 0x7fffffff) {
    throw new Error("Invalid GridPlus address index.");
  }
  switch (scheme) {
    case "standard": return `m/44'/60'/0'/0/${index}`;
    case "account": return `m/44'/60'/${index}'/0/0`;
    case "legacy": return `m/44'/60'/0'/${index}`;
    default: throw new Error("Invalid GridPlus derivation scheme.");
  }
}

export function isGridPlusPath(path: unknown, index: number): path is string {
  try {
    return (["standard", "account", "legacy"] as const)
      .some((scheme) => gridPlusPath(scheme, index) === path);
  } catch { return false; }
}

export function gridPlusPathIndices(path: string): number[] {
  const parts = path.split("/");
  if (parts.shift() !== "m" || parts.length < 4 || parts.length > 5) {
    throw new Error("Invalid GridPlus derivation path.");
  }
  return parts.map((part) => {
    if (!/^\d+'?$/.test(part)) throw new Error("Invalid GridPlus derivation path.");
    const index = Number(part.replace("'", ""));
    if (!Number.isSafeInteger(index) || index > 0x7fffffff) {
      throw new Error("Invalid GridPlus derivation path.");
    }
    return index + (part.endsWith("'") ? 0x80000000 : 0);
  });
}
