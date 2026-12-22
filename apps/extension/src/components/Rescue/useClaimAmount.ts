import { useEffect, useState } from "react";
import { isAddress, parseUnits, zeroAddress } from "viem";

// Only presentation metadata comes from the selected RPC. The exact integer
// sent to the worker must still be shown beside the contract in final review.
export function parseClaimAmount(input: string, decimals: number): string | null {
  if (
    !Number.isInteger(decimals) ||
    decimals < 0 ||
    decimals > 77 ||
    !/^\d{1,78}(\.\d{1,77})?$/.test(input) ||
    (input.split(".")[1]?.length ?? 0) > decimals
  )
    return null;
  const amount = parseUnits(input, decimals);
  return amount > 0n && amount < 1n << 256n ? String(amount) : null;
}

export function useAssetUnit(chainId: number, token: string, nativeSymbol: string) {
  const [metadata, setMetadata] = useState<{ key: string; symbol: string; decimals: number }>();
  const key = chainId + ":" + token;
  const native = token === zeroAddress;
  useEffect(() => {
    if (native || !isAddress(token)) return;
    let current = true;
    const fallback = () => {
      if (current) setMetadata({ key, symbol: "token base units", decimals: 0 });
    };
    chrome.runtime
      .sendMessage({ type: "fetchTokenInfo", tokenAddress: token, chainId })
      .then((response) => {
        if (!current) return;
        const data = response?.data;
        if (!response?.success || !Number.isInteger(data?.decimals) || data.decimals < 0 || data.decimals > 77)
          return fallback();
        const symbol =
          typeof data.symbol === "string" && /^[a-zA-Z0-9_.-]{1,18}$/.test(data.symbol)
            ? data.symbol
            : "tokens";
        setMetadata({ key, symbol, decimals: data.decimals });
      })
      .catch(fallback);
    return () => {
      current = false;
    };
  }, [chainId, token, key, native]);
  return native ? { symbol: nativeSymbol, decimals: 18 } : metadata?.key === key ? metadata : null;
}

export function useClaimAmount(chainId: number, token: string, amount: string, nativeSymbol: string) {
  const unit = useAssetUnit(chainId, token, nativeSymbol);
  return { label: unit?.symbol, raw: unit ? parseClaimAmount(amount, unit.decimals) : null };
}
