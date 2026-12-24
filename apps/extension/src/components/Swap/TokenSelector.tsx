import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import type { PortfolioToken } from "@/chrome/portfolio/api";
import type { TokenListEntry } from "@/chrome/swapApi";
import { getNativeAssetMeta } from "@/lib/chains";
import { chainHasNativeToken } from "@/constants/chainRegistry";
import { useNetworks } from "@/contexts/NetworksContext";
import { useCachedAvatarMap } from "@/hooks/useCachedAvatarSrc";
import { FullScreenPickerLayer } from "@/components/FullScreenPickerLayer";
import { TokenPickerContent } from "@/components/Swap/TokenPickerContent";
import { POPULAR_PER_CHAIN, useTokenPage } from "./useTokenPage";
import { NetworkSelectorScreen } from "@/components/shared/NetworkSelector";
import { AssetSelector } from "@/components/shared/AssetSelector";
import type { TokenSelectorProps } from "./TokenSelectorTypes";
const NATIVE_TOKEN_ADDRESS = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";

function entryToPortfolioToken(
  t: TokenListEntry,
  chainId: number,
): PortfolioToken {
  const isNative =
    t.address.toLowerCase() === NATIVE_TOKEN_ADDRESS.toLowerCase();
  return {
    contractAddress: isNative ? "native" : t.address,
    name: t.name,
    symbol: t.symbol,
    decimals: t.decimals,
    balance: "0",
    balanceFormatted: "0",
    logoUrl: t.logoURI,
    valueUsd: 0,
    priceUsd: 0,
    chainId,
  };
}
export default function TokenSelector({
  children,
  holdings,
  selectedToken,
  onSelect,
  excludeAddress,
  chainId,
  onCustomAddress,
  onSelectCustomToken,
  resolvedCustomToken,
  customTokenLoading,
  customTokenError,
  chainName,
  isLoadingHoldings = false,
  networkOptions,
  onOpenChainPicker,
  onSelectChain,
}: TokenSelectorProps) {
  const { networksInfo } = useNetworks();
  const [isOpen, setIsOpen] = useState(false);
  const [panel, setPanel] = useState<"tokens" | "chains">("tokens");
  const [search, setSearch] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const lastSubmittedRef = useRef("");
  const searchTerm = search.trim().toLowerCase();
  const excludeLower = excludeAddress?.toLowerCase();
  const closeDropdown = useCallback((restoreFocus = true) => {
    setIsOpen(false);
    setPanel("tokens");
    setSearch("");
    if (restoreFocus) {
      requestAnimationFrame(() => triggerRef.current?.focus());
    }
  }, []);
  const handleTriggerClick = () => {
    setPanel("tokens");
    setIsOpen(true);
  };
  useEffect(() => {
    if (isOpen) {
      lastSubmittedRef.current = "";
      const focusTimer = window.setTimeout(() => inputRef.current?.focus(), 50);
      return () => window.clearTimeout(focusTimer);
    }
  }, [isOpen]);
  // Auto-resolve when a valid address is typed/pasted
  useEffect(() => {
    const val = search.trim();
    if (!/^0x[a-fA-F0-9]{40}$/.test(val)) {
      lastSubmittedRef.current = "";
      return;
    }
    if (onCustomAddress && val !== lastSubmittedRef.current &&
      !holdings.some((token) => token.contractAddress.toLowerCase() === val.toLowerCase())) {
      lastSubmittedRef.current = val;
      onCustomAddress(val);
    }
  }, [search, onCustomAddress, holdings]);

  const filteredHoldings = useMemo(() => {
    const base = holdings.filter((h) => {
      const addr =
        h.contractAddress === "native"
          ? NATIVE_TOKEN_ADDRESS.toLowerCase()
          : h.contractAddress.toLowerCase();
      return addr !== excludeLower;
    });
    if (!searchTerm) return base;
    return base.filter(
      (h) =>
        h.symbol.toLowerCase().includes(searchTerm) ||
        h.name.toLowerCase().includes(searchTerm) ||
        h.contractAddress.toLowerCase().includes(searchTerm),
    );
  }, [holdings, searchTerm, excludeLower]);

  // Keep the native currency available even when a custom network has no catalog.
  const native = useMemo((): PortfolioToken | null => {
    if (!chainHasNativeToken(chainId) || excludeLower === NATIVE_TOKEN_ADDRESS.toLowerCase() ||
      holdings.some((token) => token.contractAddress === "native")) return null;
    const meta = getNativeAssetMeta(chainId, networksInfo);
    if (!meta || ![meta.name, meta.symbol, NATIVE_TOKEN_ADDRESS].some(
      (value) => value.toLowerCase().includes(searchTerm),
    )) return null;
    return {
      ...meta, chainId, contractAddress: "native", balance: "0", balanceFormatted: "0",
      valueUsd: 0, priceUsd: 0,
    };
  }, [chainId, excludeLower, holdings, networksInfo, searchTerm]);

  const exclude = useMemo(() => [
    ...holdings.map((h) => h.contractAddress.toLowerCase()),
    NATIVE_TOKEN_ADDRESS.toLowerCase(),
    ...(excludeLower ? [excludeLower] : []),
  ], [holdings, excludeLower]);
  const popular = useMemo(() => {
    const held = new Set(holdings.map((token) => token.symbol.toUpperCase()));
    return POPULAR_PER_CHAIN[chainId]?.filter((symbol) => !held.has(symbol));
  }, [chainId, holdings]);
  const page = useTokenPage({
    open: isOpen && panel === "tokens",
    chainId,
    term: searchTerm,
    localCount: filteredHoldings.length + (native ? 1 : 0),
    exclude,
    popular,
  });
  const visibleRest = useMemo(() => {
    const rows = page.rows.map((token) => entryToPortfolioToken(token, chainId));
    if (native && page.offset <= filteredHoldings.length && filteredHoldings.length < page.end) {
      rows.unshift(native);
    }
    return rows;
  }, [page.rows, page.offset, page.end, filteredHoldings.length, chainId, native]);
  const visibleHoldings = useMemo(
    () => filteredHoldings.slice(page.offset, page.end),
    [filteredHoldings, page.offset, page.end],
  );

  // The closed selector resolves its own logo. Warm only rendered picker rows.
  const cachedLogoMap = useCachedAvatarMap(
    useMemo(() => {
      const urls: Array<string | null | undefined> = [];
      if (!isOpen) return urls;

      for (const h of visibleHoldings) urls.push(h.logoUrl);
      for (const t of visibleRest) urls.push(t.logoUrl);
      if (resolvedCustomToken?.logoUrl) urls.push(resolvedCustomToken.logoUrl);
      return urls;
    }, [
      isOpen,
      visibleHoldings,
      visibleRest,
      resolvedCustomToken?.logoUrl,
    ]),
  );
  const resolveLogo = (url: string | undefined): string | undefined =>
    (url && cachedLogoMap.get(url)) || url;

  const handleSelectToken = (h: PortfolioToken) => {
    onSelect(h);
    closeDropdown();
  };

  const handleOpenNetworkPicker = () => {
    setPanel("chains");
  };

  const handleSelectChain = (nextChainId: number | null) => {
    if (nextChainId === null || !onSelectChain) return;
    if (nextChainId !== chainId) onSelectChain(nextChainId);
    setSearch("");
    setPanel("tokens");
    window.setTimeout(() => inputRef.current?.focus(), 30);
  };

  return (
    <>
      <AssetSelector
        token={selectedToken}
        chainId={chainId}
        chainName={chainName}
        triggerRef={triggerRef}
        isOpen={isOpen}
        onOpenTokenPicker={handleTriggerClick}
        onOpenChainPicker={onOpenChainPicker}
      >
        {children}
      </AssetSelector>

      {isOpen && (
        <FullScreenPickerLayer>
          {panel === "chains" && networkOptions && onSelectChain ? (
            <NetworkSelectorScreen
              variant="transfer"
              title="Select send chain"
              networks={networkOptions}
              selectedChainId={chainId}
              onSelect={handleSelectChain}
              onBack={() => {
                setPanel("tokens");
                window.setTimeout(() => inputRef.current?.focus(), 30);
              }}
            />
          ) : (
            <TokenPickerContent
              title="Send"
              inputRef={inputRef}
              search={search}
              onSearchChange={setSearch}
              onBack={() => closeDropdown()}
              holdings={visibleHoldings}
              catalog={visibleRest}
              navigation={page.navigation}
              onSelectToken={handleSelectToken}
              isSelectedToken={(token) => selectedToken?.chainId === chainId &&
                selectedToken.contractAddress.toLowerCase() === token.contractAddress.toLowerCase()}
              resolveLogo={resolveLogo}
              customLoading={customTokenLoading}
              customError={customTokenError}
              customToken={resolvedCustomToken}
              onSelectCustomToken={
                resolvedCustomToken && onSelectCustomToken
                  ? () => {
                      onSelectCustomToken(resolvedCustomToken);
                      closeDropdown();
                    }
                  : undefined
              }
              loading={isLoadingHoldings || page.loading}
              chainId={chainId}
              chainName={chainName ?? getNativeAssetMeta(chainId, networksInfo)?.chainName ?? "this network"}
              onOpenNetworkPicker={
                networkOptions && onSelectChain
                  ? handleOpenNetworkPicker
                  : undefined
              }
            />
          )}
        </FullScreenPickerLayer>
      )}
    </>
  );
}
