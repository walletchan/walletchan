import { Checkbox, HStack, Input, Text, VStack } from "@chakra-ui/react";
import { getChainConfig } from "@/constants/chainRegistry";
import { TokenIcon } from "../AssetChanges/TokenIcon";
import type { ClaimEdits, IncomingClaim } from "./claimAmounts";
import { NftIdentity } from "./NftIdentity";

export function ForwardAssetRow({ chainId, claim, edit, multiple, update }: {
  chainId: number;
  claim: IncomingClaim;
  edit?: ClaimEdits[string];
  multiple: boolean;
  update: (patch: ClaimEdits[string]) => void;
}) {
  const { asset, change, amount } = claim;
  const { nft, symbol } = change;
  const label = nft && asset.id ? symbol + " #" + asset.id : symbol;
  const chain = getChainConfig(chainId);
  const multipleIds = asset.kind === "erc721" && asset.amount !== "1";
  return (
    <VStack align="stretch" spacing={1} py={1}>
      <HStack>
        {multiple && (
          <Checkbox variant="commitment" aria-label={"Forward " + label}
            isChecked={!edit?.excluded} onChange={(e) => update({ excluded: !e.target.checked })} />
        )}
        {nft && asset.id ? (
          <NftIdentity chainId={chainId} explorer={chain.explorer}
            asset={{ ...asset, collection: change.name || symbol, nftName: nft.metadata?.name, imageUrl: nft.metadata?.image }} />
        ) : (
          <>
            <TokenIcon change={change} />
            <Text fontSize="sm" fontWeight="600" maxW={nft ? "60%" : "28%"} isTruncated>{symbol}</Text>
          </>
        )}
        {asset.kind !== "erc721" && (
          <Input flex={nft ? "0 0 27%" : 1} minW={0} textAlign="right" inputMode={nft ? "numeric" : "decimal"}
            px={2} fontSize="sm" aria-label={(nft ? "Quantity of " : "Amount in ") + label} isDisabled={edit?.excluded}
            value={edit?.amount ?? amount} onChange={(e) => update({ amount: e.target.value.trim() })} />
        )}
      </HStack>
      {!asset.id && !edit?.excluded && (
        <Input aria-label={"Token ID for " + symbol} inputMode={multipleIds ? "text" : "numeric"} fontSize="sm"
          placeholder={multipleIds ? "Enter " + asset.amount + " token IDs, comma separated" : "Enter token ID"}
          value={edit?.ids ?? ""} onChange={(e) => update({ ids: e.target.value })} />
      )}
    </VStack>
  );
}
