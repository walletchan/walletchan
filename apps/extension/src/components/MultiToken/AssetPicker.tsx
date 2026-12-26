import { formatWithCommas } from "@/lib/convertUtils";
import { useEffect, useRef, useState } from "react";
import { Box, Button, Center, Icon, Text } from "@chakra-ui/react";
import { CheckIcon } from "@chakra-ui/icons";
import { AppHeader, AppScreen, FullScreenPickerGroup, FullScreenPickerScopes,
  FullScreenPickerSearch, ListItem, ScreenBody, StickyActionBar } from "@/components/ui";
import { formatUsd } from "@/lib/currencyFormatUtils";
import type { PortfolioToken } from "@/chrome/portfolio/api";
import { getChainTotals } from "../Portfolio/Holdings/transforms";
import { NetworkSelectorScreen } from "../shared/NetworkSelector";
import { TokenPickerNetworkButton } from "../shared/TokenPickerNetworkButton";
import { assetKey, createInputAsset, MAX_INPUTS, sharesSymbol, type InputAsset } from "./model";
import { AssetRow } from "./AssetRow";

interface Props {
  holdings: PortfolioToken[];
  selected: InputAsset[];
  network: (id: number) => string;
  filterChainId: number | null;
  onFilterChainChange: (chainId: number | null) => void;
  onBack: () => void;
  onApply: (items: InputAsset[]) => void;
}

export function AssetPicker({ holdings, selected, network, filterChainId, onFilterChainChange, onBack, onApply }: Props) {
  const searchRef = useRef<HTMLInputElement>(null);
  const [choosingNetwork, setChoosingNetwork] = useState(false);
  useEffect(() => { searchRef.current?.focus(); }, [choosingNetwork]);
  // A pay balance can arrive after opening. Only follow it until the first user edit.
  const [editedDraft, setEditedDraft] = useState<InputAsset[] | null>(null);
  const draft = editedDraft ?? selected;
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(60);
  const [small, setSmall] = useState(false);
  const [picked, setPicked] = useState(false);
  const changeNetwork = (chainId: number | null) => {
    onFilterChainChange(chainId);
    setLimit(60);
    setChoosingNetwork(false);
  };
  if (choosingNetwork) {
    const totals = getChainTotals(holdings, []);
    return <NetworkSelectorScreen variant="transfer" title="Filter by network" includeAllNetworks
      allNetworksDescription="Show tokens from every network"
      networks={Array.from(totals, ([chainId, balanceUsd]) => ({
        chainId, name: network(chainId), balanceUsd, isFunded: true,
      }))}
      selectedChainId={filterChainId} onSelect={changeNetwork} onBack={() => setChoosingNetwork(false)} />;
  }
  const keys = new Set(draft.map(({ token }) => assetKey(token)));
  const query = search.trim().toLowerCase();
  const matches = holdings.filter((token) =>
    (!small || (token.valueUsd > 0 && token.valueUsd < 10)) &&
    (!picked || keys.has(assetKey(token))) &&
    [token.symbol, token.name, token.contractAddress, network(token.chainId)]
      .some((text) => text.toLowerCase().includes(query)));
  const filtered = filterChainId === null ? matches : matches.filter(token => token.chainId === filterChainId);
  const toggle = (token: PortfolioToken) => {
    const key = assetKey(token);
    if (keys.has(key)) setEditedDraft(draft.filter((item) => assetKey(item.token) !== key));
    else if (draft.length < MAX_INPUTS) setEditedDraft([...draft, createInputAsset(token)]);
  };
  const atLimit = draft.length >= MAX_INPUTS;
  const editing = selected.length >= 2;
  return (
    <AppScreen maxW="480px" mx="auto" onKeyDown={event => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      if (search) setSearch("");
      else onBack();
    }}>
      <AppHeader title="Select tokens" onBack={onBack}
        trailing={<Text fontSize="xs" color="fg.secondary" pr={2} aria-live="polite">
          {draft.length} of {MAX_INPUTS} selected
        </Text>} />
      <Box px={4} pt={3} pb={2}>
        <FullScreenPickerSearch ref={searchRef} label="Search holdings" placeholder="Token, network or contract"
          value={search} onChange={event => { setSearch(event.target.value); setLimit(60); }}
          labelTrailing={<TokenPickerNetworkButton chainId={filterChainId}
            chainName={filterChainId === null ? "All networks" : network(filterChainId)}
            onClick={() => setChoosingNetwork(true)} />} />
        <FullScreenPickerScopes aria-label="Filter holdings">
          <Icon aria-hidden="true" boxSize={4} color="fg.secondary" viewBox="0 0 24 24"
            fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round">
            <path d="M3 4h18v2l-7 8v5l-4 2v-7L3 6z" />
          </Icon>
          {[
            { label: "All", active: !small && !picked, toggle: () => { setSmall(false); setPicked(false); } },
            { label: "Under $10", active: small, toggle: () => setSmall(!small) },
            { label: "Selected", active: picked, toggle: () => setPicked(!picked) },
          ].map(({ label, active, toggle }) => (
            <Button key={label} size="xs" h="28px" minH="28px" px={2.5} variant="secondary" aria-pressed={active}
              borderWidth="1px" borderColor={active ? "border.focus" : "border.default"}
              color={active ? "accent.secondary" : "fg.primary"}
              onClick={() => { toggle(); setLimit(60); }}>{label}</Button>
          ))}
        </FullScreenPickerScopes>
      </Box>
      <ScreenBody pt={1} pb={4}>
        {filtered.length ? (
          <FullScreenPickerGroup label={search ? "Search results" : "Your tokens"}>
            {filtered.slice(0, limit).map(token => {
              const key = assetKey(token);
              const checked = keys.has(key);
              const duplicate = holdings.some(other => sharesSymbol(token, other));
              return (
                <ListItem key={key} interactive aria-pressed={checked} density="compact" py={2.5}
                  onClick={() => toggle(token)} isDisabled={!checked && atLimit} opacity={!checked && atLimit ? 0.55 : 1}>
                  <AssetRow token={token} network={network(token.chainId)} showContract={duplicate} />
                  <Box textAlign="right" maxW="38%" sx={{ fontVariantNumeric: "tabular-nums" }}>
                    <Text fontSize="sm" fontWeight="600" isTruncated>{formatWithCommas(token.balanceFormatted)}</Text>
                    {token.valueUsd > 0 && <Text fontSize="xs" color="fg.secondary" isTruncated>{formatUsd(token.valueUsd)}</Text>}
                  </Box>
                  <Center boxSize="20px" flexShrink={0} borderRadius="sm" borderWidth="1px"
                    borderColor={checked ? "accent.secondary" : "border.strong"}
                    bg={checked ? "accent.secondary" : "transparent"}>
                    {checked && <CheckIcon color="accentFg.secondary" boxSize={3} />}
                  </Center>
                </ListItem>
              );
            })}
          </FullScreenPickerGroup>
        ) : (
          <Box textAlign="center" py={8} fontSize="sm" color="fg.secondary">
            <Text>{holdings.length ? "No matching tokens" : "No available balances yet"}</Text>
            {matches.length > 0 ? <Button variant="ghost" mt={2} size="sm" color="accent.secondary"
              onClick={() => changeNetwork(null)}>Show all networks</Button> :
            (picked || small || search) && <Button variant="ghost" mt={2} size="sm" color="accent.secondary"
              onClick={() => { setSearch(""); setSmall(false); setPicked(false); changeNetwork(null); searchRef.current?.focus(); }}>
              Clear filters
            </Button>}
          </Box>
        )}
        {filtered.length > limit && <Button variant="ghost" w="full" onClick={() => setLimit(limit + 60)}>Show more</Button>}
      </ScreenBody>
      <StickyActionBar primaryAction={<Button variant="brand" w="full" isDisabled={draft.length < (editing ? 1 : 2)}
        onClick={() => onApply(draft)}>
        {draft.length >= 2 ? "Continue with " + draft.length + " tokens" :
          !editing ? "Select at least 2 tokens" : draft.length ? "Continue with 1 token" : "Select a token"}
      </Button>} />
    </AppScreen>
  );
}
