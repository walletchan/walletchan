import { useRef, useState, type ReactNode } from "react";
import {
  Button,
  HStack,
  IconButton,
  Input,
  InputGroup,
  InputLeftElement,
  InputRightElement,
  VStack,
} from "@chakra-ui/react";
import { ChevronDownIcon, CloseIcon, SearchIcon } from "@chakra-ui/icons";
import ChainIcon from "@/components/ChainIcon";
import { useNetworks } from "@/contexts/NetworksContext";
import { getResolvedChains, getVisibleChains } from "@/lib/chains";
import { NetworkSelectorScreen } from "@/components/shared/NetworkSelector";
import { FullScreenPickerLayer } from "@/components/FullScreenPickerLayer";

interface Props {
  networkIds?: number[];
  filterChainId: number | null;
  chainTotals?: ReadonlyMap<number, number>;
  onSelect: (chainId: number | null) => void;
  search?: "assets" | "positions" | "activity";
  query: string | null;
  onQuery: (query: string | null) => void;
  children?: ReactNode;
}

export function PortfolioFilters({
  networkIds,
  filterChainId,
  chainTotals,
  onSelect,
  search,
  query,
  onQuery,
  children,
}: Props) {
  const { networksInfo } = useNetworks();
  const visibleChains = networkIds
    ? getResolvedChains(undefined).filter(chain => networkIds.includes(chain.chainId))
    : getVisibleChains(networksInfo);
  const selectedChain = visibleChains.find((chain) => chain.chainId === filterChainId);
  const [isChainMenuOpen, setIsChainMenuOpen] = useState(false);
  const activity = search === "activity";
  const positions = search === "positions";
  const trigger = useRef<HTMLButtonElement>(null);
  const closeSearch = () => {
    onQuery(null);
    window.requestAnimationFrame(() => trigger.current?.focus());
  };

  return (
    <VStack align="stretch" spacing={2}>
      <HStack justify="space-between" align="center" minH="36px">
        <Button
          variant="ghost"
          size="sm"
          minH="36px"
          h="36px"
          px={2.5}
          color="fg.primary"
          _hover={{ bg: "surface.raisedHover" }}
          _active={{ transform: "none", bg: "surface.raisedHover" }}
          leftIcon={
            selectedChain ? (
              <ChainIcon
                chainId={selectedChain.chainId}
                chainName={selectedChain.name}
                size="16px"
                withChip
              />
            ) : undefined
          }
          rightIcon={<ChevronDownIcon />}
          onClick={() => setIsChainMenuOpen(true)}
        >
          {selectedChain?.name ?? "All networks"}
        </Button>

        <HStack spacing={0} align="center">
          {search && query === null && (
            <IconButton
              ref={trigger}
              aria-label={`Search ${search}`}
              icon={<SearchIcon boxSize="16px" />}
              size="sm"
              variant="ghost"
              color="fg.secondary"
              _hover={{ color: "fg.primary", bg: "surface.raisedHover" }}
              _active={{ color: "fg.primary", bg: "surface.sunken" }}
              onClick={() => onQuery("")}
            />
          )}
          {children}
        </HStack>
      </HStack>
      {search && query !== null && (
        <InputGroup size="md" h="44px">
          <InputLeftElement h="full" pointerEvents="none" color="fg.secondary">
            <SearchIcon boxSize="16px" />
          </InputLeftElement>
          <Input
            autoFocus
            aria-label={
              activity ? "Search activity" : positions
                ? "Search positions by protocol, position or asset"
                : "Search assets by token name or symbol"
            }
            placeholder={
              activity ? "Search activity" : positions ? "Search protocol, position or asset" : "Search token name or symbol"
            }
            value={query}
            onKeyDown={(event) => {
              if (event.key === "Escape") closeSearch();
            }}
            h="full"
            pr="44px"
            onChange={(event) => onQuery(event.target.value)}
          />
          <InputRightElement h="full">
            <IconButton
              aria-label={activity ? "Close activity search" : positions ? "Close position search" : "Close asset search"}
              icon={<CloseIcon boxSize="10px" />}
              size="sm"
              variant="ghost"
              color="fg.secondary"
              _hover={{ color: "fg.primary", bg: "transparent" }}
              _active={{ color: "fg.primary", bg: "transparent" }}
              onClick={closeSearch}
            />
          </InputRightElement>
        </InputGroup>
      )}

      {isChainMenuOpen && (
        <FullScreenPickerLayer>
          <NetworkSelectorScreen
            title="Filter by network"
            networks={visibleChains.map((chain) => ({
              chainId: chain.chainId,
              name: chain.name,
              nativeSymbol: chain.nativeCurrency.symbol,
              balanceUsd: chainTotals?.get(chain.chainId) ?? 0,
            }))}
            selectedChainId={filterChainId}
            includeAllNetworks
            onSelect={(chainId) => {
              onSelect(chainId);
              setIsChainMenuOpen(false);
            }}
            onBack={() => setIsChainMenuOpen(false)}
          />
        </FullScreenPickerLayer>
      )}
    </VStack>
  );
}
