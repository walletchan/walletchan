import { useMemo, useState, type ReactNode } from "react";
import { Button, HStack, Text, VStack } from "@chakra-ui/react";
import { formatUnits } from "viem";
import type { PortfolioToken } from "@/chrome/portfolio/api";
import { AppHeader, AppScreen, ScreenBody, StickyActionBar } from "@/components/ui";
import { FromAccountDisplay } from "@/components/FromAccountDisplay";
import { useNetworks } from "@/contexts/NetworksContext";
import { getVisibleChains } from "@/lib/chains";
import { useThemedToast } from "@/hooks/useThemedToast";
import BridgeChainTokenModal from "../Swap/BridgeChainTokenModal";
import { BuyTokenCard } from "../Swap/BuyTokenCard";
import SlippageSettings from "../Swap/SlippageSettings";
import { SwapPriceImpactNotice } from "../Swap/SwapPriceImpactNotice";
import { useImpactAcknowledgement } from "../Swap/useSwapPriceImpactDecision";
import type { useBuyTokenData } from "../Swap/useBuyTokenData";
import { AmountList } from "./AmountList";
import { AssetPicker } from "./AssetPicker";
import { ReviewScreen } from "./ReviewScreen";
import { prepare, type Review, type Signer } from "./prepare";
import { usePrices } from "./usePrices";
import { amountIssue, assetKey, impact, isFunded, totalOutput, type InputAsset, type Output } from "./model";

type Props = {
  signer: Signer;
  holdings: PortfolioToken[];
  initialToken: PortfolioToken | null;
  initialAmount: string;
  onBack: () => void;
  onDone: () => void;
} & ({
  mode: "send";
  field: ReactNode;
  picker: ReactNode;
  notice: ReactNode;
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
  const assets = new Map(holdings.filter((token) => chains.has(token.chainId) && isFunded(token))
    .map((token) => [assetKey(token), token]));
  if (initialToken && chains.has(initialToken.chainId) && isFunded(initialToken)) {
    assets.set(assetKey(initialToken), initialToken);
  }
  const [items, setItems] = useState<InputAsset[]>(() =>
    initialToken && initialAmount && assets.has(assetKey(initialToken))
      ? [{ token: initialToken, amount: initialAmount }] : []);
  const [selecting, setSelecting] = useState(true);
  const [hasSelection, setHasSelection] = useState(false);
  const [panel, setPanel] = useState<"tokens" | "chains" | null>(null);
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState<Review | null>(null);
  const swap = props.mode === "swap" ? props : null;
  const recipient = props.mode === "send" ? props.address : null;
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
  const decision = useImpactAcknowledgement(worst, JSON.stringify([key, prices]));
  const mismatch = props.mode === "send" && props.expectedChainId != null &&
    items.some(({ token }) => token.chainId !== props.expectedChainId);
  const allowed = !mismatch && items.every(({ token }) => chains.has(token.chainId));
  const ready = !busy && allowed && items.length >= 2 && items.every((item) => !amountIssue(item)) &&
    (swap ? quoted && !decision.blocked : !!recipient);
  const stage = async () => {
    if (!ready) return;
    setBusy(true);
    try {
      setReview(await prepare({ items, signer, recipient, output, prices, network, toast }));
    } catch (error) {
      toast({ title: "Couldn’t prepare all tokens", description: error instanceof Error ? error.message : "Try again.", status: "error" });
    } finally {
      setBusy(false);
    }
  };
  if (review) return <ReviewScreen review={review} network={network} onBack={() => setReview(null)}
    onDone={onDone} allowed={allowed && review.recipient === recipient && review.signer.accountId === signer.accountId &&
      review.signer.fromAddress === fromAddress && review.signer.accountType === accountType} />;
  if (selecting) return <AssetPicker holdings={[...assets.values()]} selected={items} network={network}
    onBack={hasSelection ? () => setSelecting(false) : onBack}
    onApply={(next) => { setItems(next); setSelecting(false); setHasSelection(true); }} />;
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
        trailing={<FromAccountDisplay chainId={items[0]?.token.chainId} address={fromAddress} />} />
      <ScreenBody pt={3} pb={4}>
        <VStack align="stretch" spacing={3} {...(busy ? { inert: "" } : {})}>
          <AmountList items={items} network={network} setItems={setItems} edit={() => setSelecting(true)}
            results={results} output={output} selling={!!swap} />
          {props.mode === "send" ? <>
            {props.field}
            <Text color={mismatch ? "status.error.emphasis" : "fg.secondary"} fontSize="xs">
              {mismatch ? "This recipient specifies a different network. Check the address or selected tokens." :
                "Each token stays on its own network. Verify the address on every network."}
            </Text>
          </> : <>
            <BuyTokenCard buyTokenInfo={props.buy.buyTokenInfo} buyTokenAddress={props.buy.buyTokenAddress}
              buyTokenLogoURI={props.buy.buyTokenLogoURI} buyChainId={props.chainId}
              unifiedBuyAmount={total} quoteLoading={loading} hasQuote={!!quoted} priceImpact={null}
              outputUsd={output && total ? Number(formatUnits(BigInt(total), output.info.decimals)) * output.price : 0}
              onOpenChainPicker={() => setPanel("chains")} onOpenTokenPicker={() => setPanel("tokens")} />
            <HStack justify={failed ? "space-between" : "flex-end"}>
              {failed && <Button variant="ghost" size="sm" onClick={retry}>Retry quotes</Button>}
              <SlippageSettings slippageBps={props.slippage} onSlippageChange={props.setSlippage} />
            </HStack>
          </>}
        </VStack>
      </ScreenBody>
      <StickyActionBar notice={props.mode === "send" ? props.notice :
        <SwapPriceImpactNotice priceImpact={worst} decision={decision} isSubmitting={busy} />}
        primaryAction={<Button variant="brand" isDisabled={items.length >= 2 && !ready} onClick={items.length < 2 ? () => setSelecting(true) : stage} isLoading={busy} loadingText="Preparing…">
          {items.length < 2 ? "Add more tokens" : loading ? "Finding routes…" : swap ? "Review swap" : "Review send"}
        </Button>} />
    </AppScreen>
  );
}
