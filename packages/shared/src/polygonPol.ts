// Polygon's system contract exposes the same balance as eth_getBalance.
// WPOL is a separate asset. Never match by symbol or balance.
export function isPolygonPolAlias(chainId: number, address: string): boolean {
  return chainId === 137 && address === "0x0000000000000000000000000000000000001010";
}

type Holding = { chainId: number; contractAddress: string; valueUsd: number };

export function normalizePolygonPol<T extends Holding>(tokens: T[]) {
  const isPol = (t: T) => t.chainId === 137 && (
    t.contractAddress === "native" ||
    t.contractAddress === "0x0000000000000000000000000000000000000000" ||
    t.contractAddress.toLowerCase() === "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee" ||
    isPolygonPolAlias(t.chainId, t.contractAddress)
  );
  const first = tokens.findIndex(isPol);
  if (first < 0) return { tokens, removedUsd: 0 };

  // Preserve a real native row even when the system contract was listed first.
  const native = tokens.findIndex(t => t.chainId === 137 && t.contractAddress === "native");
  const keep = native < 0 ? first : native;
  let removedUsd = 0;
  const holdings: T[] = [];
  for (const [index, token] of tokens.entries()) {
    if (index === keep) {
      holdings.push(native >= 0 ? token : {
        ...token, contractAddress: "native", symbol: "POL", name: "POL", decimals: 18,
      });
    } else if (isPol(token)) {
      removedUsd += token.valueUsd;
    } else {
      holdings.push(token);
    }
  }
  return { tokens: holdings, removedUsd };
}
