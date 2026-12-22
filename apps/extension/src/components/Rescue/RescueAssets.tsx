import { Box, Checkbox, Text } from "@chakra-ui/react";
import { formatEther, formatUnits } from "viem";
import { assetId, type Review } from "@/chrome/rescue/policy";
import { getChainConfig } from "@/constants/chainRegistry";
import { useNetworks } from "@/contexts/NetworksContext";
import { getResolvedChainById } from "@/lib/chains";
import { formatTokenDecimalAmount } from "@/lib/tokenAmountFormat";
import { formatUsd } from "@/lib/currencyFormatUtils";
import { ListItem } from "@/components/ui";
import { AssetRow } from "../MultiToken/AssetRow";
import { NftIdentity } from "./NftIdentity";
import { assetLabel, type Candidate, type PickedAsset } from "./inventoryScan";

export function RescueAssetRow({
  asset,
  chainId,
  amount,
  explorer,
  choice,
  compactAmount,
}: {
  asset: Candidate & { symbol?: string; decimals?: number; logoUrl?: string };
  chainId: number;
  amount?: string;
  compactAmount?: boolean;
  explorer?: string;
  choice?: {
    network: string;
    reason?: string;
    selected: boolean;
    disabled: boolean;
    toggle: (checked: boolean) => void;
  };
}) {
  const { kind, info, token, hidden } = asset;
  const nft = kind === "erc721" || kind === "erc1155";
  const label = asset.symbol || assetLabel(asset, chainId);
  const decimals = info?.decimals ?? asset.decimals;
  const name = asset.nftName || asset.collection || label;
  const onSelect = choice && !choice.disabled ? () => choice.toggle(!choice.selected) : undefined;
  const value =
    amount === undefined && asset.unverified
      ? undefined
      : amount === undefined
        ? (info?.balanceFormatted ?? asset.quantity)
        : kind === "native"
          ? formatEther(BigInt(amount))
          : decimals !== undefined
            ? formatUnits(BigInt(amount), decimals)
            : amount;
  const displayValue = compactAmount && value && value.length > 10 && !nft
    ? formatTokenDecimalAmount(value, true) : value;
  const usd = amount === undefined ? info?.valueUsd : info && info.priceUsd * Number(value);

  return (
    <ListItem
      density={nft ? "default" : "compact"}
      gap={2.5}
      overflowWrap="anywhere"
      _hover={choice && !choice.disabled ? { bg: "surface.raisedHover" } : undefined}
    >
      {!nft ? (
        <AssetRow
          network={choice?.network}
          wrap={!choice}
          contractPopover={kind === "erc20" ? { explorer, onSelect } : undefined}
          token={{
            chainId,
            contractAddress: kind === "native" ? "native" : token,
            symbol: name,
            logoUrl: info?.logoUrl ?? asset.logoUrl,
          }}
        />
      ) : (
        <NftIdentity
          asset={asset}
          chainId={chainId}
          network={choice?.network ?? getChainConfig(chainId).name}
          explorer={explorer ?? getChainConfig(chainId).explorer}
          quantity={value}
          onSelect={onSelect}
        />
      )}
      {(!nft || choice?.reason) && (
        <Box textAlign="right" maxW={compactAmount ? "52%" : "38%"} sx={{ fontVariantNumeric: "tabular-nums" }}>
          {!nft && (
            value ? (
              <Text fontWeight="600" fontSize="md" title={displayValue !== value ? value : undefined}>
                {displayValue}
              </Text>
            ) : (
              <Text fontSize="xs" color="fg.secondary">Check at review</Text>
            )
          )}
          {amount && kind === "erc20" && decimals === undefined && (
            <Text fontSize="xs" color="fg.secondary">base units</Text>
          )}
          {usd !== undefined && usd > 0 && Number.isFinite(usd) && (
            <Text fontSize="xs" color="fg.secondary">{formatUsd(usd)}</Text>
          )}
          {choice?.reason && (
            <Text fontSize="xs" color="fg.secondary">{choice.reason}</Text>
          )}
          {hidden && (
            <Text fontSize="xs" color="status.warning.emphasis">Hidden</Text>
          )}
        </Box>
      )}
      {choice && (
        <Checkbox
          isChecked={choice.selected}
          isDisabled={choice.disabled}
          position="static"
          aria-label={
            "Select " +
            name +
            (nft && !name.endsWith("#" + asset.id) ? " #" + asset.id : "") +
            (chainId === 1 ? "" : " on " + choice.network)
          }
          onChange={(e) => choice.toggle(e.target.checked)}
          _after={{
            content: '""',
            position: "absolute",
            inset: 0,
            cursor: choice.disabled ? "not-allowed" : "pointer",
          }}
        />
      )}
    </ListItem>
  );
}

export function RescueAssets({ chainId, review, chosen }: {
  chainId: number;
  review?: Review;
  chosen: PickedAsset[];
}) {
  const { networksInfo } = useNetworks();
  const explorer = getResolvedChainById(chainId, networksInfo)?.explorer ?? getChainConfig(chainId).explorer;
  const selected = chosen.filter((row) => row.chainId === chainId);
  const assets = review?.assets.map((asset) => ({
    ...selected.find((row) => assetId(row) === assetId(asset)),
    ...asset,
  })) ?? selected;
  return (
    <Box as="ul" listStyleType="none" m={0} p={0}>
      {assets.map((asset) => (
        <RescueAssetRow key={assetId(asset)} asset={asset} chainId={chainId}
          amount={"amount" in asset ? asset.amount : undefined} explorer={explorer} />
      ))}
    </Box>
  );
}
