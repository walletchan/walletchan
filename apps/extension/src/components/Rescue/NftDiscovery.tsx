import { Button, HStack, Text } from "@chakra-ui/react";
import type { useNftDiscovery } from "./useNftDiscovery";

export function NftStatus({ discovery, hasResults }: {
  discovery: ReturnType<typeof useNftDiscovery>;
  hasResults: boolean;
}) {
  const { loading, failed, incomplete, more, load } = discovery;
  if (failed || (incomplete && !more)) {
    return (
      <HStack justify="space-between">
        <Text role="status" fontSize="sm" color="status.warning.emphasis">
          {failed && !hasResults ? "Couldn’t load NFTs." : "Some NFTs may be missing."}
        </Text>
        {failed && (
          <Button size="sm" variant="ghost" color="accent.secondary" isLoading={loading} onClick={load}>
            Retry
          </Button>
        )}
      </HStack>
    );
  }
  if (!more && !loading) return null;
  return (
    <Button variant="ghost" color="accent.secondary" isLoading={loading} loadingText="Loading NFTs" onClick={load}>
      Load more NFTs
    </Button>
  );
}
