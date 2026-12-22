import { useRef, useState } from "react";
import { AddIcon } from "@chakra-ui/icons";
import { Box, Button, Checkbox, HStack, Text, VStack } from "@chakra-ui/react";
import { supportsRescueChain } from "@/chrome/rescue/capabilities";
import { useNetworks } from "@/contexts/NetworksContext";
import { getResolvedChainById } from "@/lib/chains";
import { FullScreenPickerSearch, FullScreenPickerLoading, ListSurface } from "@/components/ui";
import { FullScreenPickerLayer } from "../FullScreenPickerLayer";
import AddTokenModal from "../AddTokenModal";
import { NetworkSelectorScreen } from "../shared/NetworkSelector";
import { TokenPickerNetworkButton } from "../shared/TokenPickerNetworkButton";
import { AddNft } from "./AddNft";
import type { NftIndex } from "./nftIndex";
import { NftStatus } from "./NftDiscovery";
import { useNftDiscovery } from "./useNftDiscovery";
import { MAX_INPUTS, isFunded } from "../MultiToken/model";
import { DefiPositions } from "./DefiPositions";
import { RescueAssetRow } from "./RescueAssets";
import { assetLabel, pickedId, type Inventories, type PickedAsset } from "./inventoryScan";
import { groups, tokenKey, useInventoryBalances, type UpdateInventories } from "./useInventoryBalances";

interface Props {
  all: Map<string, PickedAsset>;
  revision: number;
  nftIndex?: NftIndex;
  setNftIndex: (page: NftIndex) => void;
  inventories: Inventories;
  setInventories: UpdateInventories;
  networks: number[];
  chosen: PickedAsset[];
  setChosen: (rows: PickedAsset[]) => void;
}

// Restart just the balance reader on a fresh scan, preserving tabs and filters.
function InventoryStatus({ inventories, setInventories, hidden }: Pick<Props, "inventories" | "setInventories"> & { hidden: boolean }) {
  const { error } = useInventoryBalances(inventories, setInventories);
  return !hidden && (error || inventories[1]?.incomplete) ? (
    <Text fontSize="sm" color="status.warning.emphasis" role="status">
      Some balances may be missing.
    </Text>
  ) : null;
}

export function InventoryPicker({ all, revision, nftIndex, setNftIndex, inventories, setInventories, networks, chosen, setChosen }: Props) {
  const { networksInfo } = useNetworks();
  const name = (id: number) => getResolvedChainById(id, networksInfo)?.name ?? "Network " + id;
  const [tab, setTab] = useState("Tokens");
  const [limit, setLimit] = useState(30);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<number | null>(null);
  const [filtering, setFiltering] = useState(false);
  const [hideSpam, setHideSpam] = useState(true);
  const [addingToken, setAddingToken] = useState(false);
  const focus = useRef<HTMLElement | null>(null);
  const nft = tab === "NFTs";
  const enabled = new Set(networks);
  const selected = new Set(chosen.map(pickedId));
  const counts = new Map<number, number>();
  for (const row of chosen) counts.set(row.chainId, (counts.get(row.chainId) ?? 0) + 1);
  const full = (chainId: number) => (counts.get(chainId) ?? 0) >= MAX_INPUTS;
  const allTokenKeys = new Set<string>();
  const hiddenTokenKeys = new Set<string>();
  for (const row of all.values()) {
    if (!row.info) continue;
    const key = tokenKey(row.info);
    allTokenKeys.add(key);
    if (row.hidden) hiddenTokenKeys.add(key);
  }

  const needle = query.trim().toLowerCase();
  const candidates = new Map(all);
  for (const row of chosen) if (!candidates.has(pickedId(row))) candidates.set(pickedId(row), row);
  // Keep explicit picks visible so they can still be removed before review.
  const hiddenSpam = (row: PickedAsset) => hideSpam && row.spam && !selected.has(pickedId(row));
  const rows = [...candidates.values()]
    .filter((row) => {
      if ((row.kind === "erc721" || row.kind === "erc1155") !== nft) return false;
      if (nft && hiddenSpam(row)) return false;
      if (filter !== null && filter !== row.chainId) return false;
      if (!nft && !row.custom && !selected.has(pickedId(row)) && !(row.info && isFunded(row.info))) {
        // Unindexed native balances are still available via the network filter.
        if (row.kind !== "native" || !enabled.has(row.chainId)) return false;
        if (!filter && !(row.chainId === 1 && row.unverified && inventories[1]?.incomplete)) return false;
      }
      return (
        !needle ||
        [assetLabel(row, row.chainId), row.info?.name, name(row.chainId), row.token, row.collection, row.nftName].some((part) =>
          part?.toLowerCase().includes(needle),
        )
      );
    })
    .sort(
      (a, b) =>
        Number(enabled.has(b.chainId)) - Number(enabled.has(a.chainId)) ||
        (b.info?.valueUsd ?? 0) - (a.info?.valueUsd ?? 0) ||
        Number(b.custom ?? false) - Number(a.custom ?? false),
    );
  const eligible = rows.filter(
    (row) =>
      enabled.has(row.chainId) &&
      !row.hidden &&
      row.info &&
      row.info.valueUsd > 0 &&
      isFunded(row.info) &&
      !selected.has(pickedId(row)),
  );
  const bulk: PickedAsset[] = [];
  const remaining = new Map(counts);
  for (const row of eligible) {
    const count = remaining.get(row.chainId) ?? 0;
    if (count < MAX_INPUTS) {
      bulk.push(row);
      remaining.set(row.chainId, count + 1);
    }
  }
  const resetSearch = () => {
    setQuery("");
    setLimit(30);
  };
  const closeFilter = () => {
    setFiltering(false);
    requestAnimationFrame(() => focus.current?.focus());
  };
  const networkButton = (
    <TokenPickerNetworkButton
      chainId={filter}
      chainName={filter ? name(filter) : "All networks"}
      onClick={() => {
        focus.current = document.activeElement as HTMLElement;
        setFiltering(true);
      }}
    />
  );
  const networkGroups = groups(inventories);
  const discovery = useNftDiscovery(networkGroups[0]?.owner, nft, nftIndex, setNftIndex, revision);
  const skeleton = discovery.loading && (!nftIndex || !rows.length);
  const nftChains = new Set<number>();
  if (filtering && nft) {
    for (const row of candidates.values()) {
      if ((row.kind === "erc721" || row.kind === "erc1155") && !hiddenSpam(row)) nftChains.add(row.chainId);
    }
  }
  const empty = !rows.length && !skeleton && !(nft && (discovery.failed || discovery.more || discovery.incomplete));
  return (
    <VStack align="stretch" spacing={3}>
      <HStack spacing={1} p={1} bg="surface.raised" borderRadius="lg">
        {["Tokens", "DeFi", "NFTs"].map((item) => (
          <Button
            key={item}
            flex={1}
            size="sm"
            variant={tab === item ? "secondary" : "ghost"}
            aria-pressed={tab === item}
            color={tab === item ? "fg.primary" : "fg.secondary"}
            onClick={() => {
              setTab(item);
              resetSearch();
            }}
          >
            {item}
          </Button>
        ))}
      </HStack>
      <InventoryStatus hidden={nft} key={revision} inventories={inventories} setInventories={setInventories} />
      {filtering && (
        <FullScreenPickerLayer>
          <NetworkSelectorScreen
            title="Filter by network"
            includeAllNetworks
            selectedChainId={filter}
            networks={nft
              ? [...new Set([...networks, ...nftChains])].map((chainId) => ({
                  chainId, name: name(chainId), isFunded: nftChains.has(chainId),
                }))
              : networkGroups.filter(
                ({ chainId, rows, positions }) =>
                  enabled.has(chainId) || positions.length > 0 ||
                  rows.some((row) => row.custom || row.kind !== "native" || (row.info && isFunded(row.info))),
              )
              .map(({ chainId, rows, positions }) => ({
                chainId,
                name: name(chainId),
                balanceUsd: tab === "DeFi"
                  ? positions.reduce((sum, item) => sum + item.valueUsd, 0)
                  : rows.reduce((sum, row) => sum + (row.info?.valueUsd ?? 0), 0),
              }))}
            onSelect={(id) => {
              setFilter(id);
              setLimit(30);
              closeFilter();
            }}
            onBack={closeFilter}
          />
        </FullScreenPickerLayer>
      )}
      {tab === "DeFi" ? (
        <>
          <HStack justify="space-between">
            <Text fontSize="xs" color="fg.secondary" flexShrink={0}>Open a dapp to withdraw.</Text>
            <Box minW={0}>{networkButton}</Box>
          </HStack>
          <DefiPositions inventories={inventories} filter={filter} onShowAllNetworks={() => setFilter(null)} />
        </>
      ) : (
        <>
          <FullScreenPickerSearch
            label={nft ? "Search NFTs" : "Search holdings"}
            placeholder={nft ? "Name, collection, contract or ID" : "Token, network or contract"}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(30);
            }}
            labelTrailing={networkButton}
          />
          {nft ? (
            <HStack justify="space-between">
              <AddNft
                networks={networks}
                initial={filter}
                name={name}
                full={full}
                add={(row) => {
                  const key = pickedId(row);
                  if (!all.has(key))
                    setInventories((current) => {
                      const group = current[row.chainId];
                      if (!group) return current;
                      return { ...current, [row.chainId]: { ...group, rows: [row, ...group.rows] } };
                    });
                  if (!selected.has(key)) setChosen([...chosen, all.get(key) ?? row]);
                  setFilter(row.chainId);
                  resetSearch();
                }}
              />
              <Checkbox
                variant="commitment"
                isChecked={hideSpam}
                onChange={(event) => setHideSpam(event.target.checked)}
              >
                <Text fontSize="sm">Hide spam</Text>
              </Checkbox>
            </HStack>
          ) : (
            <HStack justify="space-between" flexWrap="wrap">
              <Button
                size="sm"
                variant="ghost"
                color="accent.secondary"
                px={1}
                leftIcon={<AddIcon boxSize={3} />}
                onClick={() => setAddingToken(true)}
              >
                Add token
              </Button>
              {bulk.length > 0 && (
                <Button
                  size="sm"
                  variant="ghost"
                  color="accent.secondary"
                  px={1}
                  onClick={() => setChosen([...chosen, ...bulk])}
                >
                  {bulk.length === eligible.length
                    ? "Select priced assets"
                    : "Select top " + bulk.length + " priced assets"}
                </Button>
              )}
              {addingToken && (
                <AddTokenModal
                  isOpen
                  onClose={() => {
                    setAddingToken(false);
                  }}
                  existingTokenKeys={allTokenKeys}
                  allTokenKeys={allTokenKeys}
                  hiddenTokenKeys={hiddenTokenKeys}
                  onTokenAdded={() => {
                    setFilter(null);
                    resetSearch();
                  }}
                />
              )}
            </HStack>
          )}
          {skeleton && <FullScreenPickerLoading rows={rows.length ? 1 : 3} label="Loading NFTs" />}
          {empty && (
            <Text textAlign="center" py={5} fontSize="sm" color="fg.secondary">
              {!nft ? "No matching tokens." : needle ? "No matching NFTs." : "No NFTs found."}
            </Text>
          )}
          {rows.length > 0 && (
            <ListSurface>
              {rows.slice(0, limit).map((row) => {
                const key = pickedId(row);
                const checked = selected.has(key);
                const chain = getResolvedChainById(row.chainId, networksInfo);
                const reason = !enabled.has(row.chainId)
                  ? supportsRescueChain(row.chainId)
                    ? "Network disabled"
                    : "Rescue unavailable"
                  : full(row.chainId) && !checked
                    ? MAX_INPUTS + " per network"
                    : undefined;
                return (
                  <RescueAssetRow
                    key={key}
                    asset={row}
                    chainId={row.chainId}
                    explorer={chain?.explorer}
                    choice={{
                      selected: checked,
                      disabled: !!reason && !checked,
                      reason,
                      network: chain?.name ?? "Network " + row.chainId,
                      toggle: (check) =>
                        setChosen(check ? [...chosen, row] : chosen.filter((a) => pickedId(a) !== key)),
                    }}
                  />
                );
              })}
            </ListSurface>
          )}
          {nft && !skeleton && limit >= rows.length && (
            <NftStatus discovery={discovery} hasResults={rows.length > 0} />
          )}
          {limit < rows.length && (
            <Button variant="ghost" onClick={() => setLimit(limit + 30)}>
              Show more
            </Button>
          )}
        </>
      )}
    </VStack>
  );
}
