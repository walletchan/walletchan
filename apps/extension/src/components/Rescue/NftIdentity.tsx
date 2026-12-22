import { Box, HStack, Image, Text } from "@chakra-ui/react";
import { useMemo } from "react";
import { blo } from "blo";
import SafeImage from "../SafeImage";
import ChainIcon from "../ChainIcon";
import { CopyButton } from "../CopyButton";
import { TokenContractPopover } from "../shared/TokenContractPopover";
import type { Candidate } from "./inventoryScan";

function compactId(value: string) {
  return value.length > 12 ? value.slice(0, 5) + "…" + value.slice(-5) : value;
}

export function NftIdentity({ asset, chainId, network, explorer, quantity, onSelect }: {
  asset: Candidate;
  chainId: number;
  network?: string;
  explorer?: string;
  quantity?: string;
  onSelect?: () => void;
}) {
  const { token, collection, nftName, imageUrl, spam, id } = asset;
  const icon = useMemo(() => blo(token as `0x${string}`), [token]);
  const standard = asset.kind === "erc721" ? "ERC-721" : "ERC-1155";
  const suffix = "#" + id;
  const name = nftName?.endsWith(suffix) ? nftName.slice(0, -suffix.length).trim() : nftName;
  const title = name || collection || standard;
  return (
    <>
      <Box flex={1} minW={0}>
        <Box display="flex" position="relative" zIndex={1} w="fit-content" maxW="full">
          <TokenContractPopover
            address={token}
            explorer={explorer}
            symbol={title}
            triggerColor="fg.primary"
            onTriggerClick={onSelect}
            details={
              <Box mt={1} pt={2} px={1.5} pb={1} borderTopWidth="1px" borderColor="border.subtle">
                {collection && collection !== title && (
                  <Text fontSize="xs" overflowWrap="anywhere" mb={1}>{collection}</Text>
                )}
                <HStack justify="space-between" color="fg.secondary" fontSize="xs">
                  <Text>Token ID</Text>
                  <CopyButton value={id} label="Copy token ID" />
                </HStack>
                <Text fontSize="xs" fontFamily="mono" overflowWrap="anywhere" userSelect="text">{id}</Text>
                {quantity && quantity.length > 6 && (
                  <Text mt={1} fontSize="xs" overflowWrap="anywhere">Quantity {quantity}</Text>
                )}
              </Box>
            }
          >
            <HStack minW={0} spacing={3} textAlign="left">
              <SafeImage
                src={imageUrl}
                alt=""
                boxSize="36px"
                rounded="md"
                objectFit="cover"
                flexShrink={0}
                fallback={<Image src={icon} alt="" boxSize="36px" rounded="md" flexShrink={0} />}
              />
              <Box minW={0}>
                <HStack spacing={1.5} minW={0} align="baseline">
                  <Text fontSize="sm" fontWeight="700" isTruncated>{title}</Text>
                  <Text fontSize="xs" fontFamily="mono" color="fg.secondary" flexShrink={0}>
                    #{compactId(id)}
                  </Text>
                </HStack>
                <HStack mt={0.5} spacing={1.5} fontSize="xs" color="fg.secondary">
                  {network && <ChainIcon chainId={chainId} chainName={network} size="14px" withChip />}
                  <Text isTruncated>{network ? network + (title !== standard ? " · " + standard : "") : standard}</Text>
                  {spam && <Text color="status.warning.emphasis" flexShrink={0}>Spam</Text>}
                </HStack>
              </Box>
            </HStack>
          </TokenContractPopover>
        </Box>
      </Box>
      {quantity && quantity !== "1" && (
        <Text flexShrink={0} fontWeight="600" fontSize="sm" title={quantity} sx={{ fontVariantNumeric: "tabular-nums" }}>
          ×{quantity.length > 6 ? quantity.slice(0, 3) + "…" + quantity.slice(-2) : quantity}
        </Text>
      )}
    </>
  );
}
