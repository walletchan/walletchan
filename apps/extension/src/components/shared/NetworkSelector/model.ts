export interface NetworkSelectorOption {
  chainId: number;
  name: string;
  nativeSymbol?: string;
  balanceUsd?: number;
  isFunded?: boolean;
  isSelectable?: boolean;
  unavailableReason?: string;
  iconUrl?: string;
  iconBg?: string;
}

export function sortNetworkSelectorOptions<T extends NetworkSelectorOption>(
  networks: readonly T[],
  pinnedIds: readonly number[] = [],
): T[] {
  const rank = new Map(pinnedIds.map((id, index) => [id, index]));
  return [...networks].sort((a, b) => {
    const aSelectable = a.isSelectable !== false;
    const bSelectable = b.isSelectable !== false;
    if (aSelectable !== bSelectable) return aSelectable ? -1 : 1;
    if (aSelectable) {
      const aRank = rank.get(a.chainId) ?? pinnedIds.length;
      const bRank = rank.get(b.chainId) ?? pinnedIds.length;
      if (aRank !== bRank) return aRank - bRank;
    }
    const aFunded = a.isFunded ?? (a.balanceUsd ?? 0) > 0;
    const bFunded = b.isFunded ?? (b.balanceUsd ?? 0) > 0;
    if (aFunded !== bFunded) return aFunded ? -1 : 1;
    if (aFunded && bFunded) {
      const balanceDifference = (b.balanceUsd ?? 0) - (a.balanceUsd ?? 0);
      if (balanceDifference !== 0) return balanceDifference;
      return a.name.localeCompare(b.name);
    }
    if (a.chainId === 1 && b.chainId !== 1) return -1;
    if (b.chainId === 1 && a.chainId !== 1) return 1;
    return a.name.localeCompare(b.name);
  });
}

export function readNetworkPins(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((id): id is number => Number.isSafeInteger(id) && id > 0))];
}

export function toggleNetworkPin(ids: readonly number[], chainId: number): number[] {
  return ids.includes(chainId) ? ids.filter(id => id !== chainId) : [...ids, chainId];
}
