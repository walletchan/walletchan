import { tokenLogoStyle } from "@/components/shared/tokenLogoStyle";
import { formatWithCommas } from "@/lib/convertUtils";
import { CheckIcon } from "@chakra-ui/icons";
import {
  Box, Popover, PopoverBody, PopoverContent, PopoverTrigger, Portal, Text,
} from "@chakra-ui/react";
import type { RefObject } from "react";
import type { PortfolioToken } from "@/chrome/portfolio/api";
import { KNOWN_TOKEN_LOGOS } from "@/chrome/tokens/tokenLogoConstants";
import { WALLETCHAN_ICON_URL } from "@/constants/externalUrls";
import SafeImage from "@/components/SafeImage";
import { TokenPickerNetworkButton } from "@/components/shared/TokenPickerNetworkButton";
import {
  FullScreenPicker,
  FullScreenPickerEmpty,
  FullScreenPickerGroup,
  FullScreenPickerSearch,
  ListItem,
  ListItemContent,
  ListItemDescription,
  ListItemMedia,
  ListItemMeta,
  ListItemTitle,
  SkeletonRow,
} from "@/components/ui";
import { truncateAddress } from "@/lib/addressUtils";
import { formatUsd } from "@/lib/currencyFormatUtils";
import { formatTokenBalance } from "@/lib/tokenFormatUtils";
import { TokenPageControls, type TokenNavigation } from "./TokenPageControls";
import { TokenAddressRow } from "./SwapTokenControls";
import { TokenSymbolFallback } from "./TokenSymbolFallback";

interface TokenPickerContentProps {
  title: string;
  backLabel?: string;
  onBack: () => void;
  chainId: number;
  chainName: string;
  onOpenNetworkPicker?: () => void;
  inputRef: RefObject<HTMLInputElement>;
  search: string;
  onSearchChange: (value: string) => void;
  holdings: readonly PortfolioToken[];
  catalog: readonly PortfolioToken[];
  navigation: TokenNavigation;
  loading: boolean;
  noNetworks?: boolean;
  customToken?: PortfolioToken | null;
  customLoading?: boolean;
  customError?: string | null;
  onSelectCustomToken?: () => void;
  isSelectedToken: (token: PortfolioToken) => boolean;
  resolveLogo: (url: string | undefined) => string | undefined;
  onSelectToken: (token: PortfolioToken) => void;
}

function ContractAddress({ token }: { token: PortfolioToken }) {
  const address = token.contractAddress;
  return (
    <Popover trigger="hover" openDelay={300} closeDelay={200} isLazy placement="bottom-end" gutter={6} preventOverflow>
      <PopoverTrigger>
        <Text as="span" fontFamily="mono" fontSize="xs" _hover={{ color: "accent.secondary" }}>
          {truncateAddress(address)}
        </Text>
      </PopoverTrigger>
      <Portal>
        <PopoverContent
          w="280px"
          maxW="calc(100vw - 32px)"
          onClick={(event) => event.stopPropagation()}
        >
          <PopoverBody p={2}>
            <TokenAddressRow address={address} chainId={token.chainId} />
          </PopoverBody>
        </PopoverContent>
      </Portal>
    </Popover>
  );
}

function TokenRow({
  token, showBalance, selected, resolveLogo, onSelect,
}: {
  token: PortfolioToken;
  showBalance: boolean;
  selected: boolean;
  resolveLogo: TokenPickerContentProps["resolveLogo"];
  onSelect: () => void;
}) {
  const native = token.contractAddress === "native";
  const address = native ? null : <ContractAddress token={token} />;
  const packagedLogo = token.chainId === 8453 &&
    KNOWN_TOKEN_LOGOS[token.contractAddress.toLowerCase()] === WALLETCHAN_ICON_URL
    ? "/walletchan-icon.png"
    : undefined;
  const fallback = (
    <TokenSymbolFallback symbol={token.symbol} size="30px" nativeChainId={native ? token.chainId : undefined} />
  );

  return (
    <ListItem interactive density="compact" aria-pressed={selected} onClick={onSelect} py={2.5}
      sx={{
        '&[aria-pressed="true"]': {
          bg: "surface.raisedHover",
          _hover: { bg: "color-mix(in srgb, currentColor 11%, transparent)" },
        },
      }}>
      <ListItemMedia>
        {token.logoUrl || packagedLogo ? (
          <SafeImage
            src={packagedLogo ?? resolveLogo(token.logoUrl)}
            alt=""
            boxSize="30px"
            sx={tokenLogoStyle}
            fallback={fallback}
          />
        ) : fallback}
      </ListItemMedia>
      <ListItemContent>
        <ListItemTitle>
          {token.symbol || "Unknown token"}
          {selected && <CheckIcon ml={2} boxSize={3} color="accent.secondary" aria-hidden />}
        </ListItemTitle>
        <ListItemDescription>
          {showBalance && address ? address : token.name || token.symbol}
        </ListItemDescription>
      </ListItemContent>
      {showBalance ? (
        <ListItemMeta maxW="47%" title={token.balance + " " + token.symbol}>
          <Text as="span" display="block" color="fg.primary">
            {formatWithCommas(formatTokenBalance(token.balance))}
          </Text>
          {token.valueUsd > 0 && (
            <Text as="span" display="block" fontSize="xs">{formatUsd(token.valueUsd)}</Text>
          )}
        </ListItemMeta>
      ) : address && (
        <ListItemMeta flexShrink={0}>
          {address}
        </ListItemMeta>
      )}
    </ListItem>
  );
}

export function TokenPickerContent({
  title, backLabel, onBack, chainId, chainName, onOpenNetworkPicker,
  inputRef, search, onSearchChange, holdings, catalog, navigation, loading,
  noNetworks, customToken, customLoading, customError, onSelectCustomToken,
  isSelectedToken, resolveLogo, onSelectToken,
}: TokenPickerContentProps) {
  const term = search.trim().toLowerCase();
  const knownAddress = holdings.some((token) => token.contractAddress.toLowerCase() === term);
  const showLookup = /^0x[a-f0-9]{40}$/.test(term) && !knownAddress;
  const resolved = showLookup && customToken?.chainId === chainId &&
    customToken.contractAddress.toLowerCase() === term ? customToken : null;
  const results = resolved ? catalog.filter((token) => token.contractAddress.toLowerCase() !== term) : catalog;
  const showCustom = showLookup && Boolean(customLoading || customError || resolved);
  const renderToken = (token: PortfolioToken, showBalance: boolean, onSelect?: () => void) => (
    <TokenRow
      key={token.chainId + ":" + token.contractAddress}
      token={token}
      showBalance={showBalance}
      selected={isSelectedToken(token)}
      resolveLogo={resolveLogo}
      onSelect={onSelect ?? (() => onSelectToken(token))}
    />
  );

  return (
    <FullScreenPicker
      title={title}
      onBack={onBack}
      backLabel={backLabel}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          onBack();
        }
      }}
      trailing={onOpenNetworkPicker && (
        <TokenPickerNetworkButton inHeader chainId={chainId} chainName={chainName} onClick={onOpenNetworkPicker} />
      )}
      controls={
        <FullScreenPickerSearch
          ref={inputRef}
          label="Search tokens by name, symbol or address"
          hideLabel
          placeholder="Search token or address"
          value={search}
          onKeyDown={(event) => {
            if (event.key !== "Escape") event.stopPropagation();
          }}
          onChange={(event) => onSearchChange(event.target.value)}
        />
      }
    >
      {showCustom && (
        <FullScreenPickerGroup label="Token address">
          {customLoading ? <SkeletonRow /> : resolved ? (
            renderToken(resolved, true, onSelectCustomToken)
          ) : (
            <Box as="li" role="alert" px={4} py={3} color="status.error.fg">
              <Text fontSize="sm">{customError}</Text>
            </Box>
          )}
        </FullScreenPickerGroup>
      )}
      {holdings.length > 0 && (
        <FullScreenPickerGroup label="Your tokens">
          {holdings.map((token) => renderToken(token, true))}
        </FullScreenPickerGroup>
      )}
      {(results.length > 0 || (loading && !showCustom)) && (
        <FullScreenPickerGroup
          label={holdings.length ? "More tokens" : term ? "Search results" : "Tokens"}
          _notFirst={{ mt: 4 }}
        >
          {results.length ? results.map((token) => renderToken(token, false)) :
            Array.from({ length: 4 }, (_, index) => <SkeletonRow key={index} />)}
        </FullScreenPickerGroup>
      )}
      <TokenPageControls {...navigation} />
      {!loading && !showCustom && !holdings.length && !results.length && (
        <FullScreenPickerEmpty
          title={noNetworks ? "No networks available" : term ? "No matching tokens" : "No tokens available"}
          description={noNetworks ? "No supported bridge networks are available for this account."
            : term ? "Try another name, symbol, address, or network."
            : `No selectable tokens were found on ${chainName}.`}
        />
      )}
    </FullScreenPicker>
  );
}
