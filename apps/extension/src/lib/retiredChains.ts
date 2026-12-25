// Older installs persist a copy of every built-in network in sync storage.
export const RETIRED_CHAIN_IDS: ReadonlySet<number> = new Set([
  2741, // Abstract
  11124, // Abstract Sepolia
  81457, // Blast
  168587773, // Blast Sepolia
]);

/** Preserve explicit custom networks, including local forks using the same ID. */
export function isRetiredBuiltIn(entry: { chainId?: unknown; isCustom?: unknown }): boolean {
  return (
    entry.isCustom !== true &&
    typeof entry.chainId === "number" &&
    RETIRED_CHAIN_IDS.has(entry.chainId)
  );
}
