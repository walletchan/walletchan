// Relay settlement IDs are part of the signed order. Pin them independently
// of both quote responses and user-configurable network names. All listed
// destinations have 18-decimal native balances.
const destinations = new Map<number, string>([
  [1, "ethereum"], [10, "optimism"], [56, "bnb"], [130, "unichain"],
  [137, "polygon"], [143, "monad"], [146, "sonic"], [324, "zksync"],
  [480, "worldchain"], [999, "hyperevm"], [4326, "megaeth"], [4663, "robinhood"],
  [5000, "mantle"], [5042, "arc"], [9745, "plasma"], [34443, "mode"],
  [42161, "arbitrum"], [43114, "avalanche"], [57073, "ink"], [59144, "linea"],
  [80094, "berachain"], [99901, "elysium"], [534352, "scroll"],
]);

export function refillDestination(chainId: number) {
  return destinations.get(chainId);
}

export function validRefillAmount(chainId: number, amount: unknown): amount is string {
  return (chainId === 8453 || destinations.has(chainId)) && typeof amount === "string" &&
    /^[1-9]\d{0,77}$/.test(amount) && BigInt(amount) < (1n << 256n);
}
