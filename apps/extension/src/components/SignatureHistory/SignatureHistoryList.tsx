import { ActivitySearchContext } from "../Activity/activitySearchContext";
import { activityMatcher } from "../Activity/activitySearch";
import { getResolvedChains } from "@/lib/chains";
import { useNetworks } from "@/contexts/NetworksContext";
import { Box, Button, Text, VStack } from "@chakra-ui/react";
import { EditIcon } from "@chakra-ui/icons";
import { Fragment, useContext, useEffect, useMemo, useState } from "react";
import {
  EmptyState,
  EmptyStateDescription,
  EmptyStateHeader,
  EmptyStateTitle,
  ListItem,
  ListSurface,
  SkeletonRow,
} from "@/components/ui";
import { ActivityDateHeader } from "@/components/Activity/ActivityDateHeader";
import {
  groupActivityByDate,
  activityDateLabeler,
  formatTimeAgo,
} from "@/components/Activity/activityModel";
import type { SignatureHistoryEntry } from "@/chrome/signatureHistory/types";
import { useSignatureHistory } from "./useSignatureHistory";
import { signatureOrigin, signatureTitle } from "./presentation";
import { SignatureDetails } from "./SignatureDetails";

export function SignatureHistoryList({
  address,
  chainId,
}: {
  address?: string;
  chainId?: number | null;
}) {
  const { entries: history, loading, error, refresh } = useSignatureHistory(
    address,
    chainId,
  );
  const query = useContext(ActivitySearchContext);
  const { networksInfo } = useNetworks();
  const entries = useMemo(() => {
    if (!query) return history;
    const matches = activityMatcher(query);
    const now = new Date();
    const dateLabel = activityDateLabeler(now);
    const chains = new Map(getResolvedChains(networksInfo).map(chain => [chain.chainId, chain.name]));
    return history.filter(entry => matches([
      signatureTitle(entry), signatureOrigin(entry.origin), entry.origin, entry.method, entry.kind,
      entry.chainId, chains.get(entry.chainId), entry.ownerAddress, entry.safeAddress, entry.digest,
      dateLabel(entry.createdAt), formatTimeAgo(entry.createdAt, now.getTime()),
    ]));
  }, [history, networksInfo, query]);
  const [selected, setSelected] = useState<SignatureHistoryEntry | null>(null);
  const [limit, setLimit] = useState(30);
  useEffect(() => {
    setSelected(null);
    setLimit(30);
  }, [address, chainId, query]);
  const groups = groupActivityByDate(entries.slice(0, limit), new Date());
  return (
    <VStack align="stretch" spacing={3}>
      {loading ? (
        <ListSurface aria-label="Loading signatures">
          <SkeletonRow />
          <SkeletonRow />
          <SkeletonRow />
        </ListSurface>
      ) : error || !entries.length ? (
        <EmptyState>
          <EmptyStateHeader>
            <EmptyStateTitle>
              {error ? "Signatures unavailable" : query ? "No matching signatures" : "No signed messages yet"}
            </EmptyStateTitle>
            {error && <EmptyStateDescription>{error}</EmptyStateDescription>}
          </EmptyStateHeader>
          {error && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void refresh()}
            >
              Retry
            </Button>
          )}
        </EmptyState>
      ) : (
        <ListSurface aria-label="Signed message history">
          {groups.map((group) => (
            <Fragment key={group.label}>
              <ActivityDateHeader label={group.label} />
              {group.txs.map((entry) => (
                <ListItem
                  key={entry.id}
                  interactive
                  density="compact"
                  minH="64px"
                  gap={3}
                  onClick={() => setSelected(entry)}
                  aria-label={`View ${signatureTitle(entry)} for ${signatureOrigin(entry.origin)}`}
                >
                  <Box
                    bg="surface.accentTint"
                    color="accent.highlight"
                    p={2}
                    borderRadius="md"
                    flexShrink={0}
                  >
                    <EditIcon boxSize={4} />
                  </Box>
                  <Box flex={1} minW={0}>
                    <Text fontSize="sm" fontWeight="600" noOfLines={1}>
                      {signatureTitle(entry)}
                    </Text>
                    <Text fontSize="xs" color="fg.secondary" noOfLines={1}>
                      {signatureOrigin(entry.origin)}
                    </Text>
                  </Box>
                  <Text fontSize="2xs" color="fg.muted" flexShrink={0}>
                    {formatTimeAgo(entry.createdAt, Date.now())}
                  </Text>
                </ListItem>
              ))}
            </Fragment>
          ))}
        </ListSurface>
      )}
      {!loading && entries.length > limit && (
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setLimit((value) => value + 30)}
        >
          Load more signatures
        </Button>
      )}
      {selected && (
        <SignatureDetails entry={selected} onClose={() => setSelected(null)} />
      )}
    </VStack>
  );
}
