import { useMemo, useState, type ReactNode } from "react";
import { Box, Button, Center, HStack, Text, VStack } from "@chakra-ui/react";
import { ArrowDownIcon } from "@chakra-ui/icons";
import { formatUnits } from "viem";
import type { PortfolioToken } from "@/chrome/portfolio/api";
import { AppHeader, AppScreen, ScreenBody, StickyActionBar } from "@/components/ui";
import { FromAccountDisplay } from "@/components/FromAccountDisplay";
import { supportsRescueChain } from "@/chrome/rescue/capabilities";
import { useNetworks } from "@/contexts/NetworksContext";
import { getVisibleChains } from "@/lib/chains";
import { useThemedToast } from "@/hooks/useThemedToast";
import BridgeChainTokenModal from "../Swap/BridgeChainTokenModal";
import { BuyTokenCard } from "../Swap/BuyTokenCard";
import SlippageSettings from "../Swap/SlippageSettings";
import { SwapPriceImpactNotice } from "../Swap/SwapPriceImpactNotice";
import { useImpactAcknowledgement } from "../Swap/useSwapPriceImpactDecision";
import type { useBuyTokenData } from "../Swap/useBuyTokenData";
import { SendFooter, type SendFooterContext } from "../Transfer/SendFooter";
import { AmountList } from "./AmountList";
import { AssetPicker } from "./AssetPicker";
import { useRescueRecipient } from "../Swap/useRescueRecipient";
import { RescueReview } from "./RescueReview";
import { ReviewScreen } from "./ReviewScreen";
import { prepare, type Review, type Signer } from "./prepare";
import { usePrices } from "./usePrices";
import { amountIssue, assetKey, balanceSlider, createInputAsset, impact, isFunded, totalOutput, type InputAsset, type Output } from "./model";

type Props = {
  rescueAccount?: import("@/chrome/types").Account;
  signer: Signer;
  holdings: PortfolioToken[];
  initialToken: PortfolioToken | null;
  initialAmount?: string;
  onSingle: (item: InputAsset, percent: number) => void;
  onBack: () => void;
  onDone: () => void;
} & ({
  mode: "send";
  field: ReactNode;
  picker: ReactNode;
  footer: SendFooterContext;
  address: string | null;
  expectedChainId: number | null;
} | {
  mode: "swap";
  buy: ReturnType<typeof useBuyTokenData>;
  chainId: number;
  setChain: (id: number) => void;
  slippage: number;
  setSlippage: (bps: number) => void;
});

export default function MultiTokenFlow(props: Props) {
  const { signer, holdings, initialToken, initialAmount, onBack, onDone } = props;
  const { accountType, fromAddress } = signer;
  const toast = useThemedToast();
  const { networksInfo } = useNetworks();
  const chains = new Map(getVisibleChains(networksInfo, accountType).map((chain) => [chain.chainId, chain.name]));
  const network = (id: number) => chains.get(id) ?? "Chain " + id;
  const supported = (chainId: number) => chains.has(chainId) && (!props.rescueAccount || supportsRescueChain(chainId));
  const assets = new Map(holdings.filter((token) => supported(token.chainId) && isFunded(token))
    .map((token) => [assetKey(token), token]));
  if (initialToken && supported(initialToken.chainId) && isFunded(initialToken)) {
    assets.set(assetKey(initialToken), initialToken);
  }
  const [items, setItems] = useState<InputAsset[]>([]);
  const [selecting, setSelecting] = useState(true);
  const [filterChainId, setFilterChainId] = useState<number | null>(null);
  const hasSelection = items.length > 0;
  const updateItems = (next: InputAsset[]) => {
    if (next.length === 1) {
      props.onSingle(next[0], balanceSlider(next[0]).percent);
      return;
    }
    setItems(next);
    setSelecting(false);
  };
  const [panel, setPanel] = useState<"tokens" | "chains" | null>(null);
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState<Review | null>(null);
  const swap = props.mode === "swap" ? props : null;
  const rescue = !!props.rescueAccount;
  const destination = useRescueRecipient(swap?.rescueAccount, swap?.chainId ?? 1);
  const recipient = props.mode === "send" ? props.address : destination.address ?? null;
  const { buyTokenAddress, buyTokenInfo, buyTokenPriceUsd, buyTokenLogoURI } = swap?.buy ?? {};
  const chainId = swap?.chainId;
  const slippageBps = swap?.slippage;
  const output = useMemo<Output | null>(() => buyTokenInfo && buyTokenAddress && chainId && slippageBps
    ? { chainId, address: buyTokenAddress, info: buyTokenInfo,
        price: buyTokenPriceUsd ?? 0, logo: buyTokenLogoURI, slippageBps }
    : null, [buyTokenInfo, buyTokenAddress, buyTokenPriceUsd, buyTokenLogoURI, chainId, slippageBps]);
  const { prices, key, results, loading, retry } = usePrices(items, output, fromAddress,
    !review && !selecting && !panel && !!swap);
  const quoted = output && prices.length === items.length && items.length > 0;
  const total = quoted ? totalOutput(prices) : undefined;
  const worst = quoted ? Math.max(0, ...items.map((item, i) => impact(item, prices[i].buyAmount, output!) ?? 0)) : null;
  const decision = useImpactAcknowledgement(worst, JSON.stringify([key, prices, recipient]));
  const mismatch = props.mode === "send" && props.expectedChainId != null &&
    items.some(({ token }) => token.chainId !== props.expectedChainId);
  const allowed = !mismatch && items.every(({ token }) => supported(token.chainId));
  const ready = !busy && destination.valid && allowed && items.length >= 2 && items.every((item) => !amountIssue(item)) &&
    (swap ? !!quoted && !decision.blocked : !!recipient);
  const stage = async () => {
    if (!ready) return;
    setBusy(true);
    try {
      setReview(await prepare({ rescue, items, signer, recipient, output, prices, network, toast }));
    } catch (error) {
      toast({ title: "Couldn’t prepare all tokens", description: error instanceof Error ? error.message : "Try again.", status: "error" });
    } finally {
      setBusy(false);
    }
  };
  // A price arriving during preparation must still participate in the firm decision.
  const pricedReview = review?.output && !review.output.price && output?.price &&
    output.chainId === review.output.chainId && output.address === review.output.address
    ? { ...review, output: { ...review.output, price: output.price } } : review;
  const Screen = rescue || review?.groups.some(g => g.transactions.some(tx => tx.rescueOutput)) ? RescueReview : ReviewScreen;
  if (pricedReview) return <Screen source={props.rescueAccount} review={pricedReview} network={network} onBack={() => setReview(null)}
    onDone={onDone} allowed={allowed && pricedReview.recipient === recipient && pricedReview.signer.accountId === signer.accountId &&
      pricedReview.signer.fromAddress === fromAddress && pricedReview.signer.accountType === accountType} />;
  if (selecting) {
    const initial = !hasSelection && initialToken && (props.mode === "swap" || initialAmount)
      ? assets.get(assetKey(initialToken)) : undefined;
    return <AssetPicker holdings={[...assets.values()]} network={network}
      filterChainId={filterChainId} onFilterChainChange={setFilterChainId}
      selected={initial ? [createInputAsset(initial, initialAmount)] : items}
      onBack={hasSelection ? () => setSelecting(false) : onBack}
      onApply={updateItems} />;
  }
  if (props.mode === "send" && props.picker) return props.picker;
  if (panel && swap) return <BridgeChainTokenModal isOpen mode="buy" initialPanel={panel} accountType={accountType}
    initialChainId={swap.chainId} selectedTokenAddress={swap.buy.buyTokenAddress} selectedTokenChainId={swap.chainId}
    onSelect={(id, token) => { swap.setChain(id); swap.buy.setSelectedBuyToken(token); }}
    // Keep the chain draft inside the picker until a token is chosen.
    onSelectChain={() => undefined} onClose={() => setPanel(null)} fromAddress={fromAddress} holdingsAllChains={holdings} />;
  const failed = Object.values(results).some((result) => result.error);
  return (
    <AppScreen>
      <AppHeader title={swap ? "Swap tokens" : "Send tokens"} onBack={onBack} isBackDisabled={busy}
        trailing={swap && <FromAccountDisplay chainId={items[0]?.token.chainId} address={fromAddress} />} />
      <ScreenBody pt={3} pb={4}>
        <VStack align="stretch" spacing={3} {...(busy ? { inert: "" } : {})}>
          {props.mode === "send" && <>
            {props.field}
            {mismatch && <Text color="status.error.emphasis" fontSize="xs" role="alert">
              This recipient specifies a different network. Check the address or selected tokens.
            </Text>}
            {!mismatch && new Set(items.map(item => item.token.chainId)).size > 1 &&
              <HStack spacing={1.5} color="fg.secondary" fontSize="xs">
                <Text as="span" aria-hidden="true" fontSize="sm" lineHeight="1">ⓘ</Text>
                <Text>Check that the address works on each chain.</Text>
              </HStack>}
          </>}
          <AmountList items={items} network={network} setItems={updateItems} edit={() => setSelecting(true)}
            results={results} output={output} selling={!!swap} />
          {props.mode === "swap" && <>
            <Box>
              <Center mx="auto" mt="-22px" mb={1} position="relative"
                borderWidth="3px" borderColor="surface.base" boxSize="32px" rounded="lg"
                bg="accent.highlight" color="accentFg.highlight">
                <ArrowDownIcon boxSize={4} aria-hidden />
              </Center>
              <BuyTokenCard buyTokenInfo={props.buy.buyTokenInfo}
                buyTokenLogoURI={props.buy.buyTokenLogoURI} buyChainId={props.chainId}
                unifiedBuyAmount={total} quoteLoading={loading} hasQuote={!!quoted} priceImpact={null}
                outputUsd={output && total ? Number(formatUnits(BigInt(total), output.info.decimals)) * output.price : 0}
                onOpenChainPicker={() => setPanel("chains")} onOpenTokenPicker={() => setPanel("tokens")} />
            </Box>
            {destination.field}
            <HStack justify={failed ? "space-between" : "flex-end"}>
              {failed && <Button variant="ghost" size="sm" onClick={retry}>Retry quotes</Button>}
              <SlippageSettings slippageBps={props.slippage} onSlippageChange={props.setSlippage} />
            </HStack>
          </>}
        </VStack>
      </ScreenBody>
      {props.mode === "send" ? (
        <SendFooter
          {...props.footer}
          fromAddress={fromAddress}
          chainId={items[0].token.chainId}
          canSubmit={ready}
          isBusy={busy}
          onSubmit={stage}
          loadingText="Preparing…"
        />
      ) : (
        <StickyActionBar
          notice={decision.requiresAcknowledgement && (
            <SwapPriceImpactNotice priceImpact={worst} decision={decision} isSubmitting={busy} />
          )}
          primaryAction={(
            <Button variant="brand" isDisabled={!ready} onClick={stage} isLoading={busy} loadingText="Preparing…">
              {loading ? "Finding routes…" : "Review swap"}
            </Button>
          )}
        />
      )}
    </AppScreen>
  );
}
