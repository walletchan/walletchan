import { Text } from "@chakra-ui/react";
import type { rescueDetails } from "./rescueTransfers";
import { assetId } from "@/chrome/rescue/policy";
import { truncateAddress } from "@/lib/addressUtils";
import { RescueAssetRow } from "@/components/Rescue/RescueAssets";
import { LabeledAddressPopover } from "@/components/shared/LabeledAddressPopover";
import { ListItem, ListSurface, ScreenSection } from "@/components/ui";

export default function RescueSummary({ meta, chainId, explorer }: {
  meta: NonNullable<ReturnType<typeof rescueDetails>["summary"]>;
  chainId: number;
  explorer: string;
}) {
  const { assets: selected, title } = meta;
  const accounts = meta.recipient.toLowerCase() === meta.payer.toLowerCase()
    ? [["Recipient & gas payer", meta.recipient]]
    : [["Recipient", meta.recipient], ["Gas payer", meta.payer]];
  return (
    <>
      <ListSurface aria-label="Rescue destination">
        {accounts.map(([label, address]) => (
          <ListItem key={label} density="compact" justifyContent="space-between" gap={2}>
            <Text fontSize="xs" color="fg.secondary" fontWeight="600">{label}</Text>
            <LabeledAddressPopover chainId={chainId} address={address} contextLabel={label}
              label={truncateAddress(address)} showFallbackAvatar explorer={explorer} maxW="52%" />
          </ListItem>
        ))}
      </ListSurface>
      {selected.length > 0 && (
        <ScreenSection title={title}>
          <ListSurface>
            {selected.map((asset) => (
              <RescueAssetRow key={assetId(asset)} asset={asset} amount={asset.amount} compactAmount
                chainId={chainId} explorer={explorer} />
            ))}
          </ListSurface>
        </ScreenSection>
      )}
    </>
  );
}
