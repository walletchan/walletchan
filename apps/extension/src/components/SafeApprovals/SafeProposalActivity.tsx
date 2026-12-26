import { ActivityDateContext, ActivitySearchContext } from "../Activity/activitySearchContext";
import { activityMatcher } from "../Activity/activitySearch";
import { getSafeProposalPresentation } from "./safeProposalPresentation";
import { Box } from "@chakra-ui/react";
import { Fragment, useContext, useEffect, useMemo, useState } from "react";
import type { SafeProposalRecord } from "@/chrome/safe/types";
import { isUncommittedSafeRejection } from "@/chrome/safe/proposalRejectionPolicy";
import type { Account } from "@/chrome/types";
import { ActivityDateHeader } from "@/components/Activity/ActivityDateHeader";
import { buildActivityAddressLabels } from "@/components/Activity/activityIdentityModel";
import { groupActivityByDate } from "@/components/Activity/activityModel";
import { ListSurface } from "@/components/ui";
import { useNetworks } from "@/contexts/NetworksContext";
import { useAddressContacts } from "@/hooks/useAddressContacts";
import { useDappOriginFormatter } from "@/hooks/useDappOriginDisplay";
import { getResolvedChainById, getResolvedChains } from "@/lib/chains";
import { SafeProposalActivityRow } from "./SafeProposalActivityRow";
import { getSafeActivityTimestamp, getSafeProposalRequestOrigin } from "./safeProposalActivityModel";
import { sortSafeProposalsByNonceDescending } from "./safeProposalOrdering";

export function SafeProposalActivity({
  safeAccountId,
  accounts,
  filterChainId,
  onOpen,
  onVisibilityChange,
}: {
  safeAccountId: string;
  accounts: Account[];
  filterChainId: number | null;
  onOpen: (proposalId: string) => void;
  onVisibilityChange?: (visible: boolean) => void;
}) {
  const [records, setRecords] = useState<SafeProposalRecord[]>([]);
  const { networksInfo } = useNetworks();
  const { contacts } = useAddressContacts();
  const formatOrigin = useDappOriginFormatter();

  useEffect(() => {
    let active = true;
    const load = () => chrome.runtime.sendMessage(
      { type: "getSafeProposals" },
      (response) => {
        if (!active || chrome.runtime.lastError) return;
        setRecords(
          response?.success && Array.isArray(response.result)
            ? response.result
            : [],
        );
      },
    );
    load();
    const listener = (message: { type?: string }) => {
      if (message.type === "safeProposalsUpdated") load();
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => {
      active = false;
      chrome.runtime.onMessage.removeListener(listener);
    };
  }, []);

  const visible = useMemo(
    () => sortSafeProposalsByNonceDescending(
      records.filter((item) =>
        item.safeAccountId === safeAccountId &&
        !item.hiddenAt &&
        !isUncommittedSafeRejection(item) &&
        (!filterChainId || item.chainId === filterChainId)),
    ).sort((a, b) => getSafeActivityTimestamp(b) - getSafeActivityTimestamp(a)),
    [filterChainId, records, safeAccountId],
  );
  const addressLabels = useMemo(
    () => buildActivityAddressLabels(accounts, contacts),
    [accounts, contacts],
  );

  const query = useContext(ActivitySearchContext);
  const dateRange = useContext(ActivityDateContext);
  const displayRecords = useMemo(() => {
    const dated = dateRange ? visible.filter(row => dateRange.includes(getSafeActivityTimestamp(row))) : visible;
    if (!query) return dated.slice(0, 20);
    const matches = activityMatcher(query);
    const chains = new Map(getResolvedChains(networksInfo).map(chain => [chain.chainId, chain]));
    return dated.filter(proposal => {
      const chain = chains.get(proposal.chainId);
      const row = getSafeProposalPresentation(proposal, {
        addressLabels, nativeSymbol: chain?.nativeCurrency.symbol, nativeDecimals: chain?.nativeCurrency.decimals,
      });
      return matches([
        row.intent, row.context, row.status, proposal.note, chain?.name, proposal.chainId,
        formatOrigin(getSafeProposalRequestOrigin(proposal.route.origin)).label, proposal.route.origin,
        proposal.transactionHash, proposal.safeTxHash, proposal.safeAddress, proposal.transaction.to,
        "Nonce #" + proposal.transaction.nonce, ...proposal.calls.map(call => call.to),
      ]);
    }).slice(0, 20);
  }, [visible, dateRange, query, networksInfo, addressLabels, formatOrigin]);
  const dateGroups = useMemo(
    () => groupActivityByDate(displayRecords.map((proposal) => ({
      ...proposal, createdAt: getSafeActivityTimestamp(proposal),
    })), new Date()),
    [displayRecords],
  );
  useEffect(() => {
    onVisibilityChange?.(displayRecords.length > 0);
  }, [onVisibilityChange, displayRecords.length]);

  if (displayRecords.length === 0) return null;

  return (
    <Box mb={3}>
      <ListSurface aria-label="Safe proposal activity">
        {dateGroups.map((group) => (
          <Fragment key={group.label}>
            <ActivityDateHeader label={group.label} />
            {group.txs.map((proposal) => {
              const chain = getResolvedChainById(proposal.chainId, networksInfo);
              const chainName = chain?.name ?? `Chain ${proposal.chainId}`;
              const origin = getSafeProposalRequestOrigin(proposal.route.origin);
              return (
                <SafeProposalActivityRow
                  key={proposal.id}
                  proposal={proposal}
                  chainName={chainName}
                  nativeSymbol={chain?.nativeCurrency.symbol}
                  nativeDecimals={chain?.nativeCurrency.decimals}
                  addressLabels={addressLabels}
                  originDisplay={formatOrigin(origin)}
                  onOpen={() => onOpen(proposal.id)}
                />
              );
            })}
          </Fragment>
        ))}
      </ListSurface>
    </Box>
  );
}
