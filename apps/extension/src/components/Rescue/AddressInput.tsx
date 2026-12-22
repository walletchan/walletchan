import { useState } from "react";
import { Box, HStack, Input } from "@chakra-ui/react";
import MiddleTruncatedAddress from "@/components/MiddleTruncatedAddress";
import { AddressActionsPopover } from "@/components/shared/LabeledAddressPopover";
import { AddressContactAvatar } from "@/components/shared/AddressContactAvatar";
import { useNetworks } from "@/contexts/NetworksContext";
import { getResolvedChainById } from "@/lib/chains";

export function AddressInput({
  draft,
  address,
  chainId,
  onChange,
  placeholder = "0x…",
  contextLabel = "recipient address",
}: {
  draft: string;
  address?: string;
  chainId: number;
  onChange: (value: string) => void;
  placeholder?: string;
  contextLabel?: string;
}) {
  const [editing, setEditing] = useState(false);
  const { networksInfo } = useNetworks();
  return (
    <Box position="relative">
      <Input
        value={draft}
        placeholder={placeholder}
        spellCheck={false}
        autoComplete="off"
        bg="surface.raised"
        fontFamily={draft ? "mono" : "body"}
        color={address && !editing ? "transparent" : "fg.primary"}
        pr={address ? 11 : undefined}
        title={address}
        onFocus={() => setEditing(true)}
        onBlur={() => setEditing(false)}
        onChange={(event) => {
          onChange(event.target.value.trim());
        }}
      />
      {address && !editing && (
        <HStack aria-hidden pointerEvents="none" position="absolute" inset="0 44px 0 12px" spacing={2}>
          <AddressContactAvatar address={address} avatar={null} size={22} />
          <MiddleTruncatedAddress key={address} address={address} />
        </HStack>
      )}
      {address && (
        <Box position="absolute" right={1.5} top="50%" transform="translateY(-50%)" zIndex={2}>
          <AddressActionsPopover
            address={address}
            contextLabel={contextLabel}
            explorer={getResolvedChainById(chainId, networksInfo)?.explorer}
          />
        </Box>
      )}
    </Box>
  );
}
