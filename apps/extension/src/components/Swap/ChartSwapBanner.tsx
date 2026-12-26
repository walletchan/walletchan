import { useEffect, useState } from "react";
import { Button, CloseButton, HStack, Text } from "@chakra-ui/react";
import { chartLogoSources } from "@/constants/externalUrls";
import TokenLogo from "@/components/TokenLogo";
import { useChartSuggestions } from "@/hooks/useChartSuggestions";
import type { ResolvedChain } from "@/lib/chains";
import { chartChainIds, chartRoute } from "@/lib/chartRoute";
import type { ChartSuggestion } from "./chartSuggestionCache";
import { resolveChart, type ChartBuy } from "./chartSwap";

let dismissed: string | undefined;

export function ChartSwapBanner({ chains, allowed, hasDock, onSwap }: {
  chains: ResolvedChain[];
  hasDock: boolean;
  allowed?: ReadonlySet<number> | null;
  onSwap: (chainId: number, buy: ChartBuy) => void;
}) {
  const { enabled } = useChartSuggestions();
  const scope = JSON.stringify(chains.filter(c => !c.hidden && (!allowed || allowed.has(c.chainId)) &&
    chartChainIds.includes(c.chainId)).map(({ chainId, rpcUrl }) => ({ chainId, rpcUrl })));
  const [offer, setOffer] = useState<ChartSuggestion & {
    scope: string; key: string; current: () => boolean; pending?: Promise<ChartSuggestion | undefined>;
  }>();
  useEffect(() => {
    setOffer(undefined);
    if (!enabled) return;
    let generation = 0;
    let activeId: number | undefined;
    const refresh = async () => {
      const revision = ++generation;
      setOffer(undefined);
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (revision !== generation) return;
        activeId = tab?.id;
        if (!tab?.url || tab.pendingUrl || tab.id === undefined) return;
        const route = chartRoute(tab.url);
        if (!route) return;
        const key = JSON.stringify([tab.id, new URL(tab.url).hostname, route.chainId, route.id]);
        const current = () => revision === generation && dismissed !== key;
        if (!current()) return;
        const pending = resolveChart({ id: tab.id, url: tab.url }, JSON.parse(scope), current,
          undefined, cached => setOffer({ ...cached, scope, key, current, pending }));
        const result = await pending;
        if (current()) setOffer(result ? { ...result, scope, key, current } : undefined);
      } catch {
        if (revision === generation) setOffer(undefined);
      }
    };
    const updated = (id: number, change: chrome.tabs.TabChangeInfo) => {
      if (id === activeId && (change.url || change.status === "complete")) void refresh();
    };
    chrome.tabs.onActivated.addListener(refresh);
    chrome.tabs.onUpdated.addListener(updated);
    void refresh();
    return () => {
      generation++;
      chrome.tabs.onActivated.removeListener(refresh);
      chrome.tabs.onUpdated.removeListener(updated);
    };
  }, [enabled, scope]);
  const chain = chains.find(c => c.chainId === offer?.chainId);
  if (!enabled || !offer || offer.scope !== scope || !chain) return null;
  const { buy } = offer;
  const swap = async () => {
    // Only a live match can prefill Swap, even on an immediate click.
    const fresh = offer.pending ? await offer.pending.catch(() => undefined) : offer;
    if (fresh && offer.current() && fresh.chainId === offer.chainId &&
        fresh.buy.address === buy.address && fresh.buy.symbol === buy.symbol) {
      onSwap(fresh.chainId, fresh.buy);
    }
  };
  return (
    <HStack flexShrink={0} px={3} py={hasDock ? 1.5 : 2.5} spacing={2} bg="surface.raised" borderTopWidth="1px" borderColor="border.default">
      <TokenLogo symbol={buy.symbol} {...chartLogoSources(buy.logoURI)} size="24px" />
      <Text flex="1" minW={0} fontSize="sm" fontWeight="semibold" isTruncated>
        Buy/Sell {buy.symbol}?
      </Text>
      <Button variant="brand" size="xs" h="28px" minH="28px" px={3} onClick={swap}>Swap</Button>
      <CloseButton size="sm" aria-label="Dismiss swap suggestion"
        _hover={{ color: "chart.negative", bg: "transparent" }}
        onClick={() => { dismissed = offer.key; setOffer(undefined); }} />
    </HStack>
  );
}
