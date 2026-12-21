import { useEffect, useRef, useState } from "react";
import type { PortfolioToken } from "@/chrome/portfolio/api";
import { NATIVE_TOKEN_ADDRESS, type TokenInfo } from "@/chrome/swapApi";
import { matchesSwapAsset, to0xToken } from "./swapViewUtils";

interface InitialBuyToken {
  address: string;
  name: string;
  symbol: string;
  decimals: number;
  logoURI?: string;
}

interface UseBuyTokenDataOptions {
  buyChainId: number;
  holdingsAllChains: PortfolioToken[];
  initialBuyToken?: InitialBuyToken;
}

export function useBuyTokenData({
  buyChainId,
  holdingsAllChains,
  initialBuyToken,
}: UseBuyTokenDataOptions) {
  const [buyTokenAddress, setBuyTokenAddress] = useState(
    initialBuyToken?.address ?? "",
  );
  const [buyTokenInfo, setBuyTokenInfo] = useState<TokenInfo | null>(
    initialBuyToken
      ? {
          name: initialBuyToken.name,
          symbol: initialBuyToken.symbol,
          decimals: initialBuyToken.decimals,
        }
      : null,
  );
  const [buyTokenLogoURI, setBuyTokenLogoURI] = useState<string | undefined>(
    initialBuyToken?.logoURI,
  );
  const priceKey = buyChainId + ":" + buyTokenAddress.trim().toLowerCase();
  const [price, setPrice] = useState<{ key: string; usd: number } | null>(null);
  const buyTokenPriceUsd = price?.key === priceKey ? price.usd : 0;
  const tokenInfoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const buyInfoSetBySelectRef = useRef(false);

  useEffect(() => {
    if (tokenInfoTimerRef.current) clearTimeout(tokenInfoTimerRef.current);
    if (buyInfoSetBySelectRef.current) {
      buyInfoSetBySelectRef.current = false;
      return;
    }

    setBuyTokenInfo(null);
    const address = buyTokenAddress.trim();
    if (!address || !/^0x[a-fA-F0-9]{40}$/.test(address)) return;

    let cancelled = false;
    const timerId = setTimeout(() => {
      chrome.runtime.sendMessage(
        {
          type: "fetchTokenInfo",
          tokenAddress: address,
          chainId: buyChainId,
        },
        (response) => {
          if (cancelled) return;
          setBuyTokenInfo(response?.success && response.data ? response.data : null);
        },
      );
    }, 300);
    tokenInfoTimerRef.current = timerId;
    return () => {
      cancelled = true;
      clearTimeout(timerId);
      if (tokenInfoTimerRef.current === timerId) {
        tokenInfoTimerRef.current = null;
      }
    };
  }, [buyTokenAddress, buyChainId]);

  useEffect(() => {
    // Keep a known price while refreshing the same asset. A new key never inherits it.
    const address = buyTokenAddress.trim();
    if (!address || !/^0x[a-fA-F0-9]{40}$/.test(address)) return;

    const isNative =
      address.toLowerCase() === NATIVE_TOKEN_ADDRESS.toLowerCase();
    const held = holdingsAllChains.find(
      (token) =>
        token.chainId === buyChainId &&
        (token.contractAddress.toLowerCase() === address.toLowerCase() ||
          (isNative && token.contractAddress === "native")),
    );
    if (held && held.priceUsd > 0) {
      setPrice({ key: priceKey, usd: held.priceUsd });
      return;
    }

    let cancelled = false;
    chrome.runtime.sendMessage(
      { type: "fetchTokenPrice", chainId: buyChainId, address },
      (response) => {
        if (!cancelled && response?.success && response.priceUsd > 0) {
          setPrice({ key: priceKey, usd: response.priceUsd });
        }
      },
    );
    return () => { cancelled = true; };
  }, [buyTokenAddress, buyChainId, holdingsAllChains, priceKey]);

  const setSelectedBuyToken = (token: PortfolioToken) => {
    if (matchesSwapAsset(token, buyChainId, buyTokenAddress) && buyTokenInfo) return;
    buyInfoSetBySelectRef.current = token.chainId !== buyChainId ||
      to0xToken(token) !== buyTokenAddress;
    setBuyTokenAddress(to0xToken(token));
    setBuyTokenInfo({
      name: token.name,
      symbol: token.symbol,
      decimals: token.decimals,
    });
    setBuyTokenLogoURI(token.logoUrl);
  };

  const setKnownBuyToken = (
    address: string,
    info: TokenInfo,
    logoURI?: string,
  ) => {
    buyInfoSetBySelectRef.current = true;
    setBuyTokenAddress(address);
    setBuyTokenInfo(info);
    setBuyTokenLogoURI(logoURI);
  };

  const clearBuyToken = () => {
    setBuyTokenAddress("");
    setBuyTokenInfo(null);
    setBuyTokenLogoURI(undefined);
  };

  return {
    buyTokenAddress,
    setBuyTokenAddress,
    buyTokenInfo,
    setBuyTokenInfo,
    buyTokenLogoURI,
    setBuyTokenLogoURI,
    buyTokenPriceUsd,
    setSelectedBuyToken,
    setKnownBuyToken,
    clearBuyToken,
  };
}
