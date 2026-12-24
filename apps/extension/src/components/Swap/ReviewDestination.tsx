import { useLayoutEffect } from "react";
import type { Account } from "@/chrome/types";
import { RecipientSafetyNotice } from "../Transfer/RecipientSafetyNotice";
import { useSendRecipientSafety } from "../Transfer/hooks/useSendRecipientSafety";
import { Box, HStack, Text } from "@chakra-ui/react";
import { getAddress } from "viem";
import { CopyButton } from "@/components/CopyButton";
import { AddressContactAvatar } from "@/components/shared/AddressContactAvatar";
import { AddressActionsPopover } from "@/components/shared/LabeledAddressPopover";
import { useNetworks } from "@/contexts/NetworksContext";
import { useAddressContact } from "@/hooks/useAddressContacts";
import { getResolvedChainById } from "@/lib/chains";

export function ReviewMinimum({ amount, exactAmount, label = "Minimum received" }: { amount: string; exactAmount?: string; label?: string }) {
  return (
    <HStack
      px={3}
      py={2.5}
      justify="space-between"
      borderTopWidth="1px"
      borderColor="border.subtle"
      fontSize="xs"
      overflowWrap="anywhere"
    >
      <Text color="fg.secondary" fontWeight="600">
        {label}
      </Text>
      <Text title={exactAmount} textAlign="right" fontWeight="600" sx={{ fontVariantNumeric: "tabular-nums" }}>
        {amount}
      </Text>
    </HStack>
  );
}

export function ReviewRecipient({ address, chainId }: { address: string; chainId?: number }) {
  const { networksInfo } = useNetworks();
  const explorer = chainId && getResolvedChainById(chainId, networksInfo)?.explorer;
  const { contact } = useAddressContact(address);
  const checksum = getAddress(address);
  return (
    <HStack px={3} py={2.5} spacing={2.5} borderTopWidth="1px" borderColor="border.subtle">
      <AddressContactAvatar address={checksum} avatar={null} size={30} />
      <Box minW={0} flex={1}>
        <Text fontSize="xs" fontWeight="600" color="fg.secondary" overflowWrap="anywhere">
          Recipient{contact?.label && " · " + contact.label}
        </Text>
        <Text fontSize="sm" fontFamily="mono" overflowWrap="anywhere" lineHeight="shorter">
          {checksum.slice(0, 21)}
          <wbr />
          {checksum.slice(21)}
        </Text>
      </Box>
      {explorer ? (
        <AddressActionsPopover address={checksum} contextLabel="recipient address" explorer={explorer} />
      ) : (
        <CopyButton value={checksum} label="Copy recipient address" />
      )}
    </HStack>
  );
}

export function DestinationCheck({
  address,
  source,
  chainId,
  setAllowed,
}: {
  address: string;
  source: Account;
  chainId: number;
  setAllowed: (key: string) => void;
}) {
  const safety = useSendRecipientSafety({
    recipient: address,
    resolvedAddress: address,
    fromAddress: source.address,
    chainId,
  });
  useLayoutEffect(() => {
    setAllowed(safety.canProceed ? [source.id, chainId, address].join("/") : "");
  }, [safety.canProceed, chainId, address, source.id, setAllowed]);
  return <RecipientSafetyNotice address={address} safety={safety} />;
}
