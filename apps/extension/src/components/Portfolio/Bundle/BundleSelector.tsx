import { Box, Button, Flex, HStack, Menu, MenuButton, MenuItem, MenuList, Portal, Text } from "@chakra-ui/react";
import { CheckIcon, ChevronDownIcon } from "@chakra-ui/icons";
import type { Bundle } from "@/chrome/portfolio/bundles";
import type { OwnerIdentity } from "./ShareTooltip";

interface Props {
  bundles: Bundle[];
  current: Bundle;
  ownerAvatar: OwnerIdentity;
  onSelect: (id: string) => void;
}

export function BundleLabel({ bundle: { name, addresses }, ownerAvatar }: {
  bundle: Bundle;
  ownerAvatar: OwnerIdentity;
}) {
  return (
    <HStack flex={1} minW={0} spacing={3} textAlign="left">
      <Flex flexShrink={0} aria-hidden="true">
        {addresses.slice(0, 4).map((address, index) => (
          <Box
            key={address}
            ml={index ? "-10px" : 0}
            rounded="full"
            overflow="hidden"
            borderWidth="2px"
            borderColor="surface.raised"
            bg="surface.raised"
          >
            {ownerAvatar(address)}
          </Box>
        ))}
      </Flex>
      <Box minW={0}>
        <Text isTruncated fontSize="sm" fontWeight="semibold" lineHeight="short" title={name}>
          {name}
        </Text>
        <Text fontSize="xs" fontWeight="normal" color="text.secondary" lineHeight="short">
          {addresses.length} {addresses.length === 1 ? "address" : "addresses"}
        </Text>
      </Box>
    </HStack>
  );
}

export function BundleSelector({ bundles, current, ownerAvatar, onSelect }: Props) {
  return (
    <Menu matchWidth isLazy placement="bottom-start">
      <MenuButton
        as={Button}
        variant="outline"
        flex={1}
        minW={0}
        h="54px"
        px={3}
        aria-label={`Current bundle: ${current.name}`}
        sx={{ "& > span": { minWidth: 0 } }}
      >
        <HStack>
          <BundleLabel bundle={current} ownerAvatar={ownerAvatar} />
          <ChevronDownIcon boxSize={5} />
        </HStack>
      </MenuButton>
      <Portal>
        <MenuList minW={0} maxH="min(50vh, 320px)" overflowY="auto" bg="surface.raised" p={1}>
          {bundles.map((bundle) => (
            <MenuItem
              key={bundle.id}
              aria-current={bundle.id === current.id}
              onClick={() => onSelect(bundle.id)}
              rounded="md"
              px={2}
              py={2}
              gap={2}
            >
              <BundleLabel bundle={bundle} ownerAvatar={ownerAvatar} />
              {bundle.id === current.id && <CheckIcon boxSize={3.5} color="accent.highlight" />}
            </MenuItem>
          ))}
        </MenuList>
      </Portal>
    </Menu>
  );
}
