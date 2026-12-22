import { useState } from "react";
import { FormControl, FormLabel, HStack, Text } from "@chakra-ui/react";
import { WarningTwoIcon } from "@chakra-ui/icons";
import { getAddress, isAddress } from "viem";
import type { Account } from "@/chrome/types";
import { supportsRescueChain } from "@/chrome/rescue/capabilities";
import { AddressInput } from "../Rescue/AddressInput";
import { DestinationCheck } from "./ReviewDestination";

export function useRescueRecipient(source: Account | undefined, chainId: number, sourceChainId?: number) {
  const [draft, setDraft] = useState("");
  const [allowed, setAllowed] = useState("");
  const address =
    source &&
    isAddress(draft) &&
    BigInt(draft) > 0xffffn &&
    source.address.toLowerCase() !== draft.toLowerCase()
      ? getAddress(draft)
      : undefined;
  const unsupported = source && sourceChainId !== undefined && !supportsRescueChain(sourceChainId);
  const valid = !source || (!unsupported && !!address && allowed === [source.id, chainId, address].join("/"));
  const field = unsupported ? (
    <HStack role="alert" color="status.warning.emphasis" spacing={2} align="start" mt={1}>
      <WarningTwoIcon aria-hidden mt="2px" />
      <Text fontSize="sm">Gas sponsorship unavailable. Choose another sell network.</Text>
    </HStack>
  ) : (
    source && (
      <FormControl mt={1} isInvalid={!!draft && !address}>
        <FormLabel fontSize="sm">Receive in a fresh wallet</FormLabel>
        <AddressInput
          draft={draft}
          address={address}
          chainId={chainId}
          placeholder="Independent wallet address"
          onChange={(value) => {
            setAllowed("");
            setDraft(value);
          }}
        />
        <Text fontSize="xs" mt={1} color={draft && !address ? "status.error.emphasis" : "fg.secondary"}>
          {draft && !address ? "Enter a valid, separate address." : "The quote provider sees both addresses."}
        </Text>
        {address && (
          <DestinationCheck
            key={draft}
            address={address}
            source={source}
            chainId={chainId}
            setAllowed={setAllowed}
          />
        )}
      </FormControl>
    )
  );
  return { address, valid, field };
}
