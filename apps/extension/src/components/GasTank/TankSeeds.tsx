import { Box, Button, Flex, Stack, Text } from "@chakra-ui/react";
import { ChevronRightIcon } from "@chakra-ui/icons";
import type { TankState } from "./useTankSeeds";
import { Fuel } from "./Fuel";

export function TankSeeds({ seeds, onPick }: {
  seeds: TankState; onPick: (id: string) => void;
}) {
  const { groups, saving, error, loading } = seeds;
  return <Stack spacing={4}>
    {!loading && <Text color="fg.secondary" fontSize="sm">
      Your gas tank is derived from your seed phrase.
    </Text>}
    {!loading && !!groups.length && <Stack spacing={2}>
      {groups.map(group => {
        return <Button key={group.id} variant="unstyled" h="auto" py={3} px={3}
          display="flex" gap={3} whiteSpace="normal" textAlign="left" borderWidth="1px" borderRadius="xl"
          bg="surface.raised"
          borderColor="border.default"
          _hover={{borderColor:"accent.highlight"}} isDisabled={saving}
          onClick={() => onPick(group.id)}>
          <Flex align="center" justify="center" color="accent.highlight" flexShrink={0}><Fuel /></Flex>
          <Box flex={1} minW={0}>
            <Text fontWeight="semibold" fontSize="sm" overflowWrap="anywhere">{group.name}</Text>
            <Text mt={0.5} color="fg.secondary" fontWeight="normal" fontSize="xs">
              {group.accountCount} {group.accountCount === 1 ? "account" : "accounts"}
            </Text>
          </Box>
          <ChevronRightIcon boxSize={5} color="fg.secondary" />
        </Button>;
      })}
    </Stack>}
    {error && <Text role="alert" color="status.error.emphasis" fontSize="sm">{error}</Text>}
  </Stack>;
}
