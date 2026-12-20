import { useEffect, useRef, useState } from "react";
import { Box, Button, HStack, Input, Text, VStack } from "@chakra-ui/react";
import { CheckIcon } from "@chakra-ui/icons";
import { AppHeader, AppScreen, ScreenBody, StickyActionBar } from "@/components/ui";
import { formatUsd } from "@/lib/currencyFormatUtils";
import type { PortfolioToken } from "@/chrome/portfolio/api";
import { assetKey, MAX_INPUTS, portion, sharesSymbol, type InputAsset } from "./model";
import { AssetRow } from "./AssetRow";

interface Props {
  holdings: PortfolioToken[];
  selected: InputAsset[];
  network: (id: number) => string;
  onBack: () => void;
  onApply: (items: InputAsset[]) => void;
}

export function AssetPicker({ holdings, selected, network, onBack, onApply }: Props) {
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => { searchRef.current?.focus(); }, []);
  const [draft, setDraft] = useState(selected);
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(60);
  const [small, setSmall] = useState(false);
  const [picked, setPicked] = useState(false);
  const keys = new Set(draft.map(({ token }) => assetKey(token)));
  const filtered = holdings.filter((token) =>
    (!small || (token.valueUsd > 0 && token.valueUsd < 10)) &&
    (!picked || keys.has(assetKey(token))) &&
    [token.symbol, token.name, token.contractAddress, network(token.chainId)]
      .some((text) => text.toLowerCase().includes(search.trim().toLowerCase())));
  const toggle = (token: PortfolioToken) => {
    const key = assetKey(token);
    if (keys.has(key)) setDraft(draft.filter((item) => assetKey(item.token) !== key));
    else if (draft.length < MAX_INPUTS) {
      const amount = portion(token, token.contractAddress === "native" ? 95 : 100);
      setDraft([...draft, { token, amount }]);
    }
  };
  return (
    <AppScreen>
      <AppHeader title="Select tokens" onBack={onBack} />
      <ScreenBody pt={3} pb={4}>
        <VStack align="stretch" spacing={2}>
          <Input ref={searchRef} type="search" aria-label="Search holdings" placeholder="Token, network or contract"
            value={search} onChange={(event) => { setSearch(event.target.value); setLimit(60); }} />
          <HStack>
            <Button size="xs" minH="32px" variant={small ? "secondary" : "ghost"}
              aria-pressed={small} onClick={() => setSmall(!small)}>Under $10</Button>
            <Button size="xs" minH="32px" variant={picked ? "secondary" : "ghost"}
              aria-pressed={picked} onClick={() => setPicked(!picked)}>Selected ({draft.length})</Button>
            <Text ml="auto" color="fg.secondary" fontSize="xs">Up to {MAX_INPUTS}</Text>
          </HStack>
          <Box>
            {filtered.slice(0, limit).map((token) => {
              const key = assetKey(token);
              const checked = keys.has(key);
              const duplicate = holdings.some((other) => sharesSymbol(token, other));
              return (
                <Button key={key} variant="unstyled" display="flex" w="full" h="auto" px={2} py={2.5}
                  gap={3} aria-pressed={checked} onClick={() => toggle(token)}
                  bg={checked ? "surface.raised" : "transparent"} _hover={{ bg: "surface.raisedHover" }}
                  isDisabled={!checked && draft.length >= MAX_INPUTS}>
                  <AssetRow token={token} network={network(token.chainId)} showContract={duplicate} />
                  <Box textAlign="right" maxW="40%" sx={{ fontVariantNumeric: "tabular-nums" }}>
                    <Text fontSize="sm" isTruncated>{token.valueUsd > 0 ? formatUsd(token.valueUsd) : "—"}</Text>
                    <Text fontSize="xs" fontWeight="500" color="fg.secondary" isTruncated>{token.balanceFormatted}</Text>
                  </Box>
                  <Box display="grid" placeItems="center" boxSize="20px" flexShrink={0} borderRadius="md"
                    border="1px solid" borderColor={checked ? "accent.highlight" : "border.strong"}
                    bg={checked ? "accent.highlight" : "transparent"}>
                    {checked && <CheckIcon color="accentFg.highlight" boxSize={3} />}
                  </Box>
                </Button>
              );
            })}
            {!filtered.length && <Text textAlign="center" py={8} fontSize="sm" color="fg.secondary">
              {holdings.length ? "No matching tokens" : "No available balances yet"}
            </Text>}
            {filtered.length > limit && <Button variant="ghost" w="full" onClick={() => setLimit(limit + 60)}>Show more</Button>}
          </Box>
        </VStack>
      </ScreenBody>
      <StickyActionBar primaryAction={<Button variant="brand" w="full" isDisabled={draft.length < 2}
        onClick={() => onApply(draft)}>{draft.length < 2 ? "Select at least 2 tokens" : "Continue with " + draft.length + " tokens"}</Button>} />
    </AppScreen>
  );
}
