import { SubmissionRoute } from "../shared/SubmissionRoute";
import { useEffect, useRef, useState } from "react";
import { ArrowBackIcon, ChevronRightIcon, SettingsIcon } from "@chakra-ui/icons";
import {
  Button,
  Drawer,
  DrawerBody,
  DrawerCloseButton,
  DrawerContent,
  DrawerHeader,
  DrawerOverlay,
  HStack,
  IconButton,
  PortalManager,
  Text,
  Tooltip,
  VStack,
  useDisclosure,
  useToken,
} from "@chakra-ui/react";
import { configuredRescueRelay, privateRescueEndpoint, rescueRelayLabel, type RescueRelay } from "@/chrome/rescue/capabilities";
import ChainIcon from "@/components/ChainIcon";
import { NetworkEndpoints } from "./NetworkEndpoints";
import { getRpcHostname } from "@/components/Settings/rpcEndpointModel";
import {
  FullScreenPickerSearch,
  ListItem,
  ListItemContent,
  ListItemDescription,
  ListItemMedia,
  ListItemTitle,
  ListSurface,
} from "@/components/ui";
import { useNetworks } from "@/contexts/NetworksContext";
import { getVisibleChains } from "@/lib/chains";
import { useSheetTransitionSound } from "@/sounds/useSheetTransitionSound";
import { useTheme } from "@/theme";

export function RescueRpcSettings({ networks, disabled, route, swap }: {
  networks: number[];
  swap?: boolean;
  disabled?: boolean;
  route?: { chainId: number; relay: RescueRelay; label: string };
}) {
  const { networksInfo } = useNetworks();
  const popoverLayer = useToken("zIndices", "popover");
  const { tokens } = useTheme();
  const { isOpen, onOpen, onClose } = useDisclosure();
  const routeChainId = route?.chainId;
  const privateSwap = swap && route?.relay !== "public";
  useSheetTransitionSound(isOpen);
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<number>();
  const chains = getVisibleChains(networksInfo).filter((c) => !c.isCustom && networks.includes(c.chainId));
  const chain = chains.find((c) => c.chainId === selected);
  const opened = useRef<string>();
  const endpoint = chain && JSON.stringify([chain.chainId, chain.rpcUrl, swap ? chain.swapUseRpc : chain.rescueUseRpc]);
  const open = () => {
    setQuery("");
    setSelected(route?.chainId);
    opened.current = undefined;
    onOpen();
  };
  // Public-only networks save immediately, while private routes use Save.
  // Close a review shortcut only when an actual endpoint change persisted.
  useEffect(() => {
    if (!isOpen || !routeChainId || !endpoint || selected !== routeChainId) return;
    if (opened.current && opened.current !== endpoint) onClose();
    opened.current = endpoint;
  }, [isOpen, onClose, routeChainId, selected, endpoint]);
  const back = () => {
    setSelected(undefined);
    requestAnimationFrame(() => search.current?.focus());
  };
  const needle = query.trim().toLowerCase();
  const matches = chains.filter((c) => c.name.toLowerCase().includes(needle) || String(c.chainId) === needle);

  return (
    <>
      {route ? (
        <Tooltip label="Broadcasts through private mempool" hasArrow={false} placement="top"
          isDisabled={!privateSwap || isOpen || disabled}>
          <Button
            ref={trigger}
            aria-label={"RPC settings for " + chains.find((c) => c.chainId === route.chainId)?.name}
            title={swap ? undefined : route.label}
            aria-description={route.label}
            variant="unstyled"
            position="relative"
            display="inline-flex"
            alignItems="center"
            _hover={{ opacity: 0.8 }}
            px={0}
            h="44px"
            minW={0}
            maxW={swap ? "clamp(76px, calc(100vw - 248px), 144px)" : "clamp(100px, 26vw, 144px)"}
            flexShrink={0}
            isDisabled={disabled}
            onClick={open}
          >
            <SubmissionRoute relay={route.relay} label={route.label} />
          </Button>
        </Tooltip>
      ) : (
        <IconButton
          ref={trigger}
          aria-label="RPC settings"
          isDisabled={disabled}
          icon={<SettingsIcon boxSize={4} />}
          variant="ghost"
          boxSize="44px"
          mr={-3}
          onClick={open}
        />
      )}
      <Drawer
        isOpen={isOpen}
        onClose={onClose}
        placement="bottom"
        initialFocusRef={chain ? undefined : search}
        finalFocusRef={trigger}
      >
        <DrawerOverlay />
        <DrawerContent
          mx="auto"
          w="min(100vw, 592px)"
          maxH="min(85vh, 640px)"
          borderTop={tokens.borders.thin}
          borderColor="border.default"
          borderTopRadius={tokens.radii.modal}
        >
          <DrawerCloseButton aria-label="Close RPC settings" boxSize="44px" />
          <DrawerHeader px={4} pr={14} py={3}>
            <HStack minH="36px">
              {chain && !swap && (
                <IconButton
                  aria-label="Back to networks"
                  icon={<ArrowBackIcon boxSize={5} />}
                  variant="ghost"
                  boxSize="44px"
                  ml={-3}
                  autoFocus
                  onClick={back}
                />
              )}
              {chain && <ChainIcon chainId={chain.chainId} size="24px" withChip />}
              <Text as="h2" fontSize="lg">{chain?.name ?? "RPC settings"}</Text>
            </HStack>
          </DrawerHeader>
          <DrawerBody px={4} pt={0} pb="calc(16px + env(safe-area-inset-bottom, 0px))" overflowY="auto">
            {chain ? (
              <PortalManager zIndex={Number(popoverLayer)}>
                <NetworkEndpoints
                  swap={swap}
                  key={endpoint}
                  chain={chain}
                  onSaved={route ? onClose : back}
                />
              </PortalManager>
            ) : (
              <VStack align="stretch" spacing={3}>
                <Text fontSize="sm" color="fg.secondary">Changes apply across WalletChan.</Text>
                <FullScreenPickerSearch
                  ref={search}
                  label="Search networks"
                  hideLabel
                  placeholder="Network name or chain ID"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
                {matches.length ? (
                  <ListSurface>
                    {matches.map((item) => {
                      const relay = configuredRescueRelay(item.chainId, item.rescueUseRpc);
                      const endpoint = relay === "public" ? item.rpcUrl : privateRescueEndpoint(item.chainId);
                      return (
                        <ListItem key={item.chainId} interactive onClick={() => setSelected(item.chainId)}>
                          <ListItemMedia><ChainIcon chainId={item.chainId} size="24px" withChip /></ListItemMedia>
                          <ListItemContent>
                            <ListItemTitle>{item.name}</ListItemTitle>
                            <ListItemDescription isTruncated>{getRpcHostname(endpoint)}</ListItemDescription>
                          </ListItemContent>
                          {relay === "public" ? (
                            <Text as="span" fontSize="xs" color="fg.secondary" flexShrink={0}>
                              {item.rescueUseRpc ? "Custom RPC" : rescueRelayLabel(relay)}
                            </Text>
                          ) : (
                            <SubmissionRoute relay={relay} />
                          )}
                          <ChevronRightIcon color="fg.muted" boxSize={5} />
                        </ListItem>
                      );
                    })}
                  </ListSurface>
                ) : (
                  <Text p={4} textAlign="center" color="fg.secondary" fontSize="sm">No matching networks.</Text>
                )}
              </VStack>
            )}
          </DrawerBody>
        </DrawerContent>
      </Drawer>
    </>
  );
}
