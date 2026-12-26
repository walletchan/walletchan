/**
 * Smart Account (EIP-7702) section for the Account Settings modal.
 *
 * Per-chain delegation status for PK / Seed Phrase accounts. Shows the EOA's
 * current onchain delegation and the user's custom override (if any), with
 * an Edit button that opens EditDelegateModal for that chain.
 *
 * Chains shown:
 *   - Every chain in EIP7702_SUPPORTED_CHAIN_IDS (the built-in Pectra set).
 *   - Plus every non-hidden chain in the user's `networksInfo` (custom EVM
 *     chains they've added) so they can see / revoke / re-delegate even on
 *     chains where we don't ship a WalletChan default delegate.
 *   - Plus any chain with a stored customDelegate that's no longer in the
 *     networks list (leftover) — so cleanup is still possible.
 */

import { useEffect, useMemo, useState } from "react";
import {
  HStack,
  VStack,
  Text,
  Button,
  Spinner,
  Collapse,
} from "@chakra-ui/react";
import {
  CheckCircleIcon,
  EditIcon,
} from "@chakra-ui/icons";
import {
  CHAIN_REGISTRY,
  EIP7702_SUPPORTED_CHAIN_IDS,
  EIP_7702_DEFAULT_DELEGATE,
} from "@/constants/chainRegistry";
import EditDelegateModal from "@/components/EditDelegateModal";
import ChainIcon from "@/components/ChainIcon";
import { useNetworks } from "@/contexts/NetworksContext";
import { getResolvedChains } from "@/lib/chains";
import type { Account } from "@/chrome/types";
import {
  ListItem,
  ListItemActions,
  ListItemContent,
  ListItemMedia,
  ListItemTitle,
  ListSurface,
} from "@/components/ui";

type Address = `0x${string}`;

interface DelegationStatus {
  delegate: Address | null;
  source: "onchain" | "default" | "none" | null;
  onchainDelegate: Address | null;
  customDelegate: Address | null;
  needsAuthorization: boolean;
  error?: string;
}

function fetchStatus(
  accountId: string,
  chainId: number,
): Promise<DelegationStatus> {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(
      { type: "getDelegationStatus", accountId, chainId },
      (
        res:
          | {
              success: true;
              delegate: Address | null;
              source: "onchain" | "default" | "none";
              needsAuthorization: boolean;
              onchainDelegate: Address | null;
              customDelegate: Address | null;
            }
          | { success: false; error: string }
          | undefined,
      ) => {
        if (!res || !res.success) {
          resolve({
            delegate: null,
            source: null,
            onchainDelegate: null,
            customDelegate: null,
            needsAuthorization: false,
            error: res && !res.success ? res.error : "Failed to resolve",
          });
          return;
        }
        resolve({
          delegate: res.delegate,
          source: res.source,
          onchainDelegate: res.onchainDelegate,
          customDelegate: res.customDelegate,
          needsAuthorization: res.needsAuthorization,
        });
      },
    );
  });
}

function shortAddress(addr: Address | null): string {
  if (!addr) return "Not delegated";
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

function sourceLabel(status: DelegationStatus): string | null {
  const onchain = status.onchainDelegate?.toLowerCase();
  if (onchain) {
    if (onchain === EIP_7702_DEFAULT_DELEGATE.toLowerCase()) {
      return "WalletChan default";
    }
    const custom = status.customDelegate?.toLowerCase();
    if (custom && custom === onchain) return "Custom";
    // External delegate: distinguish "we can keep using it" (it implements
    // ERC-7821 — resolver returns source: "onchain", needsAuthorization:
    // false) from "we'll replace it" (it doesn't — resolver returns source:
    // "default", needsAuthorization: true, onchainDelegate populated). The
    // second case can surprise the user when the next batch flips their
    // delegation, so call it out explicitly.
    if (status.source === "default" && status.needsAuthorization) {
      return "External · replaced on next batch";
    }
    return "External (set elsewhere)";
  }
  if (status.source === "default") {
    return "Default on next batch";
  }
  // Custom chains without a WalletChan default: the headline address line
  // already says "Not delegated", so don't repeat it on the second line.
  return null;
}

interface Props {
  account: Account;
  accountId: string;
  resolvedName: string | null;
  resolvedAvatar: string | null;
}

export default function SmartAccountSection({
  account,
  accountId,
  resolvedName,
  resolvedAvatar,
}: Props) {
  const { networksInfo } = useNetworks();
  const [statuses, setStatuses] = useState<Record<number, DelegationStatus>>({});
  const [editingChain, setEditingChain] = useState<number | null>(null);
  const chainNameById = useMemo(() => {
    const map = new Map<number, string>();
    for (const c of getResolvedChains(networksInfo)) {
      map.set(c.chainId, c.name);
    }
    return map;
  }, [networksInfo]);

  const networkChainIds = useMemo(() => {
    return getResolvedChains(networksInfo)
      .filter((c) => !c.hidden)
      .map((c) => c.chainId);
  }, [networksInfo]);

  const chainIds = useMemo(() => {
    const set = new Set<number>(EIP7702_SUPPORTED_CHAIN_IDS);
    for (const cid of networkChainIds) set.add(cid);
    for (const [cid, s] of Object.entries(statuses)) {
      if (s.customDelegate) set.add(Number(cid));
    }
    return Array.from(set);
  }, [networkChainIds, statuses]);

  // Depend on network IDs, not statuses updated by this effect.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const initialIds = Array.from(
        new Set<number>([
          ...EIP7702_SUPPORTED_CHAIN_IDS,
          ...networkChainIds,
        ]),
      );
      const results = await Promise.all(
        initialIds.map(async (cid) => ({
          chainId: cid,
          status: await fetchStatus(accountId, cid),
        })),
      );
      if (cancelled) return;
      setStatuses((prev) => {
        const next = { ...prev };
        for (const r of results) next[r.chainId] = r.status;
        return next;
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [accountId, networkChainIds]);

  return (
    <VStack spacing={2} align="stretch">
      <Collapse in animateOpacity unmountOnExit>
        <VStack spacing={2} align="stretch">
          <ListSurface>
            {chainIds.map((chainId) => {
              const status = statuses[chainId];
              // Prefer the user's configured chain name (covers custom EVM
              // chains, which CHAIN_REGISTRY doesn't carry). Falls back to the
              // built-in registry, then a `Chain <id>` placeholder for chains
              // that aren't in either source (leftover customDelegate cleanup).
              const displayName =
                chainNameById.get(chainId) ||
                CHAIN_REGISTRY.find((c) => c.chainId === chainId)?.name ||
                `Chain ${chainId}`;
              const statusSource = status ? sourceLabel(status) : null;

              return (
                <ListItem key={chainId}>
                  <ListItemMedia>
                    <ChainIcon
                      chainId={chainId}
                      chainName={displayName}
                      size="24px"
                      withChip
                    />
                  </ListItemMedia>
                  <ListItemContent>
                    <ListItemTitle>{displayName}</ListItemTitle>
                    {!status ? (
                      <Spinner size="xs" alignSelf="flex-start" />
                    ) : (
                      <VStack spacing={0} align="flex-start" minW={0}>
                        <HStack spacing={1.5} minW={0}>
                          <Text
                            fontSize="xs"
                            fontFamily="mono"
                            color="fg.secondary"
                            noOfLines={1}
                          >
                            {shortAddress(status.onchainDelegate)}
                          </Text>
                          {status.onchainDelegate && (
                            <CheckCircleIcon
                              boxSize={3.5}
                              color="chart.positive"
                              flexShrink={0}
                              aria-label="Delegated"
                            />
                          )}
                        </HStack>
                        {statusSource && (
                          <Text
                            fontSize="xs"
                            color="fg.muted"
                            lineHeight="1.4"
                          >
                            {statusSource}
                          </Text>
                        )}
                      </VStack>
                    )}
                  </ListItemContent>
                  <ListItemActions>
                    <Button
                      size="sm"
                      variant="secondary"
                      leftIcon={<EditIcon boxSize={3.5} />}
                      onClick={() => setEditingChain(chainId)}
                      isDisabled={!status}
                    >
                      Edit
                    </Button>
                  </ListItemActions>
                </ListItem>
              );
            })}
          </ListSurface>
        </VStack>
      </Collapse>

      {editingChain !== null && (
        <EditDelegateModal
          isOpen
          account={account}
          accountId={accountId}
          resolvedName={resolvedName}
          resolvedAvatar={resolvedAvatar}
          chainId={editingChain}
          currentStatus={statuses[editingChain]}
          onClose={() => setEditingChain(null)}
        />
      )}
    </VStack>
  );
}
