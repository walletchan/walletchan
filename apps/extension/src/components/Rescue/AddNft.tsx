import { useEffect, useRef, useState } from "react";
import { AddIcon, ChevronRightIcon } from "@chakra-ui/icons";
import { Button, FormControl, FormLabel, HStack, Input, Text, VStack } from "@chakra-ui/react";
import { getAddress, isAddress, zeroAddress } from "viem";
import { AppHeader, AppScreen, ScreenBody, StickyActionBar } from "@/components/ui";
import AddTokenChainPicker from "../AddTokenChainPicker";
import ChainIcon from "../ChainIcon";
import { FullScreenPickerLayer } from "../FullScreenPickerLayer";
import type { PickedAsset } from "./inventoryScan";
import { isUint256 } from "./nftIndex";

type Props = {
  networks: number[];
  initial: number | null;
  name: (id: number) => string;
  full: (id: number) => boolean;
  add: (row: PickedAsset) => void;
};

export function AddNft(props: Props) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = () => {
    setOpen(false);
    requestAnimationFrame(() => trigger.current?.focus());
  };
  return (
    <>
      <Button ref={trigger} size="sm" variant="ghost" color="accent.secondary" px={1}
        leftIcon={<AddIcon boxSize={3} />} onClick={() => setOpen(true)}>
        Add NFT
      </Button>
      {open && <NftForm {...props} close={close} />}
    </>
  );
}

function NftForm({ networks, initial, name, full, add, close }: Props & { close: () => void }) {
  const [chainId, setChainId] = useState(initial && networks.includes(initial) ? initial : networks[0]);
  const [kind, setKind] = useState<"erc721" | "erc1155">("erc721");
  const [contract, setContract] = useState("");
  const [id, setId] = useState("");
  const [search, setSearch] = useState("");
  const [choosing, setChoosing] = useState(false);
  const network = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  const back = () => {
    if (!choosing) return close();
    setSearch("");
    setChoosing(false);
    requestAnimationFrame(() => network.current?.focus());
  };
  const validContract = isAddress(contract) && contract !== zeroAddress;
  const validId = isUint256(id);
  const canAdd = networks.includes(chainId) && !full(chainId) && validContract && validId;
  return (
    <FullScreenPickerLayer onKeyDown={(event) => { if (event.key === "Escape") back(); }}>
      {choosing ? (
        <AddTokenChainPicker
          chains={networks.map((id) => ({ chainId: id, name: name(id) }))}
          selectedChainId={chainId} search={search} onSearchChange={setSearch}
          onBack={back} onSelect={(id) => { setChainId(id); back(); }}
        />
      ) : (
        <AppScreen maxW="480px" mx="auto">
          <AppHeader title="Add NFT" onBack={close} headingRef={heading} />
          <ScreenBody pt={4}>
            <VStack as="form" id="rescue-add-nft" align="stretch" spacing={4} onSubmit={(event) => {
              event.preventDefault();
              if (!canAdd) return;
              add({ chainId, token: getAddress(contract), kind, id });
              close();
            }}>
              <FormControl>
                <FormLabel>Network</FormLabel>
                <Button ref={network} variant="secondary" w="full" minH="48px" justifyContent="space-between"
                  rightIcon={<ChevronRightIcon boxSize={5} />} onClick={() => setChoosing(true)}>
                  <HStack minW={0}>
                    <ChainIcon chainId={chainId} chainName={name(chainId)} size="22px" withChip />
                    <Text isTruncated>{name(chainId)}</Text>
                  </HStack>
                </Button>
              </FormControl>
              <HStack spacing={1} p={1} bg="surface.raised" borderRadius="lg" role="group" aria-label="NFT standard">
                {(["erc721", "erc1155"] as const).map((standard) => (
                  <Button key={standard} flex={1} size="sm" aria-pressed={standard === kind}
                    variant={standard === kind ? "secondary" : "ghost"} onClick={() => setKind(standard)}>
                    {standard === "erc721" ? "ERC-721" : "ERC-1155"}
                  </Button>
                ))}
              </HStack>
              <FormControl isInvalid={!!contract && !validContract}>
                <FormLabel>Contract address</FormLabel>
                <Input placeholder="0x..." fontFamily="mono" spellCheck={false} value={contract}
                  onChange={(e) => setContract(e.target.value.trim())} />
              </FormControl>
              <FormControl isInvalid={!!id && !validId}>
                <FormLabel>Token ID</FormLabel>
                <Input placeholder="0" inputMode="numeric" fontFamily="mono" value={id}
                  onChange={(e) => setId(e.target.value.trim())} />
              </FormControl>
              {full(chainId) && <Text color="status.warning.emphasis" fontSize="sm">Selection limit reached on {name(chainId)}.</Text>}
            </VStack>
          </ScreenBody>
          <StickyActionBar primaryAction={
            <Button type="submit" form="rescue-add-nft" variant="brand" isDisabled={!canAdd}>Add to selection</Button>
          } />
        </AppScreen>
      )}
    </FullScreenPickerLayer>
  );
}
