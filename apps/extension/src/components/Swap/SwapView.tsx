import { isDirectSigningAccountType } from "@/chrome/accounts/accountTypePolicy";
import { MultiTokenFlow } from "../MultiToken/lazy";
import { memo, useMemo, useEffect, useRef, useState } from "react";
import { NATIVE_TOKEN_ADDRESS } from "@/chrome/swapApi";
import type { PortfolioToken } from "@/chrome/portfolio/api";
import { SWAP_SUPPORTED_CHAIN_IDS } from "@/constants/chainRegistry";
import { getChainConfig } from "@/constants/chainConfig";
import { useNetworks } from "@/contexts/NetworksContext";
import { usePinnedNetworkIds } from "@/components/shared/NetworkSelector";
import { getNativeAssetMeta, getResolvedChainById, getVisibleChains } from "@/lib/chains";
import BridgeChainTokenModal from "./BridgeChainTokenModal";
import SwapConfirmation from "./SwapConfirmation";
import { RescueSwapConfirmation } from "./RescueSwap";
import { useRescueRecipient } from "./useRescueRecipient";
import { BunkerSwapConfirmation } from "./BunkerSwapConfirmation";
import { SwapFormScreen } from "./SwapFormScreen";
import { bridgeImpactQuote, getExecutableBridgeRoute } from "./bridgeRouteUtils";
import type { SwapViewProps } from "./swapViewTypes";
import { buildFlippedSellToken, findNativeTokenForChain, matchesSwapAsset, pickDefaultSwapSellToken, resolveInitialSwapChainId, to0xToken } from "./swapViewUtils";
import { useBuyTokenData } from "./useBuyTokenData";
import { useImpersonatedSwapPolicy } from "./useImpersonatedSwapPolicy";
import { usePreparedSwap } from "./usePreparedSwap";
import { useSellTokenData } from "./useSellTokenData";
import { useSwapAmount } from "./useSwapAmount";
import { bunkerSwapSellToken, useResumeSwapReview } from "./useBunkerSwapPresentation";
import { formatUnits } from "viem";
import { useSwapFeeTier } from "../Staking/hooks/useSwapFeeTier";
import { useSwapQuotes } from "./useSwapQuotes";
import { useSwapSlippage } from "./useSwapSlippage";
import { getSwapSubmissionKind } from "./swapSubmissionModel";
import { useSwapPriceImpactDecision } from "./useSwapPriceImpactDecision";

function SwapView({
  rescueAccount, resumeSwap, onRefreshBunkerSwap, fromAddress, accountId, accountType, selectableChainIds, bunkerAccount, isPopup,
  chainId: initialChainId,
  chainName: initialChainName,
  onBack,
  onStake,
  onSwapInitiated,
  onSafeProposalCreated,
  // The swap surface deliberately keeps its chain pair independent from the
  // global/per-tab dapp chain. Keep this prop for the stable public shape.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  onChainChange: _onChainChange,
  retry,
  initialBuyToken: providedInitialBuyToken,
  initialSellToken: providedInitialSellToken,
}: SwapViewProps) {
  const initialSellToken = useMemo(() => resumeSwap ? bunkerSwapSellToken(resumeSwap.context, resumeSwap.chainId) : providedInitialSellToken, [resumeSwap, providedInitialSellToken]);
  const initialBuyToken = useMemo(() => resumeSwap ? { ...resumeSwap.context.buy, logoURI: resumeSwap.context.buy.logo ?? undefined } : providedInitialBuyToken, [resumeSwap, providedInitialBuyToken]);
  const initialSwapChainId = resolveInitialSwapChainId(initialChainId, initialSellToken, bunkerAccount?.chainId);
  const [multiple, setMultiple] = useState(false);
  const [sellChainId, setSellChainId] = useState(initialSwapChainId);
  const [buyChainId, setBuyChainId] = useState(retry?.buyChainId ?? initialSwapChainId);
  const [picker, setPicker] = useState<{ side: "sell" | "buy"; panel: "chains" | "tokens" } | null>(null);
  const { networksInfo } = useNetworks();
  const isBridge = sellChainId !== buyChainId;
  const sellChainConfig = getChainConfig(sellChainId);
  const chainName = getResolvedChainById(sellChainId, networksInfo)?.name || sellChainConfig.name || initialChainName;
  const canSendImpersonatedTransaction = useImpersonatedSwapPolicy(accountType, sellChainId);
  const resolvedBuyChainName =
    getResolvedChainById(buyChainId, networksInfo)?.name ??
    getChainConfig(buyChainId).name;
  const { holdingsAllChains, sellToken, setSellToken } = useSellTokenData({
    fromAddress,
    chainId: sellChainId,
    isSwapSupported: multiple || SWAP_SUPPORTED_CHAIN_IDS.has(sellChainId),
    initialSellToken,
  });
  const pinnedIds = usePinnedNetworkIds(!initialSellToken && !sellToken);
  const autoSelectedSellRef = useRef(Boolean(initialSellToken));
  useEffect(() => {
    if (autoSelectedSellRef.current || initialSellToken || sellToken ||
      pinnedIds === null || holdingsAllChains.length === 0) return;
    const eligibleIds = new Set(getVisibleChains(networksInfo, accountType, bunkerAccount?.chainId)
      .map(chain => chain.chainId)
      .filter(id => !selectableChainIds || selectableChainIds.has(id)));
    const cachedTopToken = pickDefaultSwapSellToken(holdingsAllChains, undefined, eligibleIds, pinnedIds);
    if (!cachedTopToken) return;
    autoSelectedSellRef.current = true;
    setSellChainId(cachedTopToken.chainId);
    setBuyChainId(cachedTopToken.chainId);
    setSellToken(cachedTopToken);
  }, [holdingsAllChains, initialSellToken, selectableChainIds, sellToken, setSellToken, pinnedIds, networksInfo, accountType, bunkerAccount?.chainId]);
  const amount = useSwapAmount(sellToken, resumeSwap ? formatUnits(BigInt(resumeSwap.context.sell.amount), resumeSwap.context.sell.decimals) : retry?.amount);
  const buyToken = useBuyTokenData({
    buyChainId,
    holdingsAllChains,
    initialBuyToken,
  });
  const { slippageBps, setSlippageBps } = useSwapSlippage(resumeSwap?.context.slippageBps ?? retry?.slippageBps);
  const destination = useRescueRecipient(rescueAccount, buyChainId, sellChainId);
  const tier = useSwapFeeTier(multiple ? "" : fromAddress);
  const quotes = useSwapQuotes({
    rank: tier?.index,
    sellToken: multiple ? null : sellToken,
    buyTokenAddress: buyToken.buyTokenAddress,
    sellTokenAmount: amount.sellTokenAmount,
    fromAddress,
    slippageBps,
    sellChainId,
    buyChainId,
    isBridge,
  });
  const bridgeRoute = getExecutableBridgeRoute(quotes.bridgeQuote);
  const handleFlip = () => {
    const nextSellToken = buildFlippedSellToken({
      buyTokenAddress: buyToken.buyTokenAddress,
      buyTokenInfo: buyToken.buyTokenInfo,
      buyTokenPriceUsd: buyToken.buyTokenPriceUsd,
      buyTokenLogoURI: buyToken.buyTokenLogoURI,
      buyChainId,
      holdings: holdingsAllChains,
    });
    const previousSellToken = sellToken;
    const previousSellChainId = sellChainId;
    setSellChainId(buyChainId);
    setBuyChainId(previousSellChainId);
    setSellToken(nextSellToken);
    if (previousSellToken) {
      buyToken.setKnownBuyToken(
        to0xToken(previousSellToken),
        {
          name: previousSellToken.name,
          symbol: previousSellToken.symbol,
          decimals: previousSellToken.decimals,
        },
        previousSellToken.logoUrl,
      );
    } else {
      buyToken.clearBuyToken();
    }
    amount.resetAmount();
    quotes.clearQuotes();
  };
  const handlePickerSelection = (chainId: number, picked: PortfolioToken | null, side = picker?.side) => {
    if (!side) return;
    // A delayed holdings refresh must not refill a side the user just cleared.
    autoSelectedSellRef.current = true;
    const selling = side === "sell";
    const movesToken = !!picked && (selling
      ? matchesSwapAsset(picked, buyChainId, buyToken.buyTokenAddress)
      : matchesSwapAsset(sellToken, chainId, to0xToken(picked)));

    if (selling) {
      if (buyChainId === sellChainId && !buyToken.buyTokenAddress) setBuyChainId(chainId);
      setSellChainId(chainId);
      setSellToken(picked);
      if (movesToken) buyToken.clearBuyToken();
    } else {
      if (!movesToken && matchesSwapAsset(picked, buyChainId, buyToken.buyTokenAddress)) return;
      setBuyChainId(chainId);
      if (picked) buyToken.setSelectedBuyToken(picked);
      else buyToken.clearBuyToken();
      if (movesToken) setSellToken(null);
    }
    if (selling || movesToken) {
      amount.resetAmount();
      amount.setIsUsdMode(false);
    }
    quotes.clearQuotes();
  };
  const sellAmountNumber = parseFloat(amount.sellTokenAmount) || 0;
  const insufficientBalance = sellAmountNumber > amount.sellBalance;
  const unifiedBuyAmount = isBridge
    ? bridgeRoute?.output?.amount
    : quotes.quote?.buyAmount;
  const inputUsd =
    sellToken && sellAmountNumber > 0 && sellToken.priceUsd > 0
      ? sellAmountNumber * sellToken.priceUsd
      : 0;
  const { outputUsd, priceImpact, decision: priceImpactDecision } = useSwapPriceImpactDecision({
    inputUsd, outputAmount: unifiedBuyAmount, sellChainId, buyChainId,
    quote: isBridge ? bridgeRoute && quotes.bridgeQuote && bridgeImpactQuote(quotes.bridgeQuote, bridgeRoute) : quotes.quote,
    buyTokenDecimals: buyToken.buyTokenInfo?.decimals,
    buyTokenPriceUsd: buyToken.buyTokenPriceUsd, quoteLoading: quotes.quoteLoading,
    reviewContext: [destination.address, accountId, accountType, fromAddress, sellChainId, buyChainId,
      sellToken?.contractAddress, sellToken?.decimals, amount.sellTokenAmount,
      buyToken.buyTokenAddress, buyToken.buyTokenInfo?.decimals,
      slippageBps, quotes.quote, quotes.bridgeQuote, picker],
  });
  const submissionKind = getSwapSubmissionKind(accountType, isBridge);
  const canSwap = Boolean(destination.valid &&
    sellToken &&
      /^0x[a-fA-F0-9]{40}$/.test(buyToken.buyTokenAddress.trim()) &&
      buyToken.buyTokenInfo &&
      sellAmountNumber > 0 &&
      !insufficientBalance &&
      (isBridge ? bridgeRoute : quotes.quote) &&
      !quotes.quoteLoading &&
      (!selectableChainIds || (selectableChainIds.has(sellChainId) && selectableChainIds.has(buyChainId))) &&
      submissionKind !== "unsupported",
  );
  const nativeMax = amount.isMaxMode && sellToken?.contractAddress === "native" && !rescueAccount;
  const prepared = usePreparedSwap({
    nativeMax,
    rescueRecipient: destination.address,
    sellToken,
    buyTokenInfo: buyToken.buyTokenInfo,
    buyTokenAddress: buyToken.buyTokenAddress,
    buyTokenLogoURI: buyToken.buyTokenLogoURI,
    buyTokenPriceUsd: buyToken.buyTokenPriceUsd,
    sellTokenAmount: amount.sellTokenAmount,
    quote: quotes.quote,
    isBridge,
    fromAddress,
    accountId,
    accountType,
    sellChainId,
    buyChainId,
    chainName,
    resolvedBuyChainName,
    slippageBps,
    onSwapInitiated,
    onSafeProposalCreated,
  });
  useResumeSwapReview(resumeSwap, canSwap, prepared.stagePlan);
  const sourceNative = findNativeTokenForChain(holdingsAllChains, sellChainId);
  if (
    prepared.showConfirmation &&
    prepared.preparedRequestId &&
    prepared.preparedTransactions &&
    sellToken &&
    buyToken.buyTokenInfo &&
    prepared.preparedQuote
  ) {
    const isBuyNative = buyToken.buyTokenAddress.toLowerCase() === NATIVE_TOKEN_ADDRESS.toLowerCase();
    const Review = rescueAccount || prepared.preparedTransactions.some(entry => entry.rescueOutput) ? RescueSwapConfirmation : accountType === "safeBunker" ? BunkerSwapConfirmation : SwapConfirmation;
    return (
      <Review rescueAccount={rescueAccount} onRefreshBunkerSwap={onRefreshBunkerSwap} bunkerAccount={bunkerAccount} isPopup={isPopup} onSwapInitiated={onSwapInitiated}
        noteRequestId={prepared.noteRequestId}
        requestId={prepared.preparedRequestId} key={prepared.preparedRequestId}
        refillDelegation={prepared.prepared7702}
        transactions={prepared.preparedTransactions}
        sellToken={sellToken}
        firmQuote={prepared.preparedQuote}
        sellAmount={prepared.preparedSellAmount}
        sellUsd={prepared.preparedSellUsd}
        buyTokenInfo={buyToken.buyTokenInfo}
        buyAmount={prepared.preparedQuote.buyAmount}
        buyTokenDecimals={buyToken.buyTokenInfo.decimals}
        buyTokenLogoURI={buyToken.buyTokenLogoURI || (isBuyNative ? getNativeAssetMeta(buyChainId, networksInfo)?.logoUrl : undefined)}
        isBuyNative={isBuyNative}
        buyUsd={prepared.impactReview.outputUsd}
        impactReview={prepared.impactReview}
        chainId={sellChainId}
        chainName={chainName}
        fromAddress={fromAddress}
        accountId={accountId}
        accountType={accountType}
        isBatched={!!rescueAccount || !!prepared.preparedBatchTx}
        batchedTx={prepared.preparedBatchTx ?? undefined}
        eip7702Delegate={prepared.prepared7702?.needsAuth ? prepared.prepared7702.delegate : undefined}
        eip7702OnchainDelegate={prepared.prepared7702?.needsAuth ? prepared.prepared7702.onchainDelegate : undefined}
        submissionError={prepared.quoteExpired ? "Quote expired." : undefined}
        onConfirm={prepared.confirm}
        onCancel={prepared.cancel} onRefreshQuote={() => { void prepared.stagePlan(prepared.initialFeeToken); }}
        initialFeeToken={prepared.initialFeeToken}
        onMaxFeeChange={nativeMax ? prepared.stagePlan : undefined}
        isSubmitting={prepared.isSubmitting} repricing={prepared.repricing}
        onGasEstimates={prepared.setSwapGasEstimates}
        onValidityChange={prepared.setSwapGasValid}
        isNativeGasValid={prepared.swapGasValid}
        isConfirmDisabled={accountType === "impersonator" && !canSendImpersonatedTransaction}
        bridgeMeta={
          isBridge
            ? {
                destinationChainId: buyChainId,
                destinationChainName: resolvedBuyChainName,
                routeName: prepared.preparedTransactions.at(-1)?.bridge?.routeName ?? bridgeRoute?.routeDetails?.name,
                estimatedTime: bridgeRoute?.estimatedTime,
                sourceNativePriceUsd: sourceNative?.priceUsd,
              }
            : undefined
        }
      />
    );
  }
  const multiSigner = accountId && isDirectSigningAccountType(accountType) ? { accountId, accountType, fromAddress } : null;
  if (multiple && multiSigner) {
    return <MultiTokenFlow key={accountId} mode="swap" onStake={onStake} rescueAccount={rescueAccount} signer={multiSigner}
      holdings={holdingsAllChains} initialToken={sellToken}
      initialAmount={!nativeMax && amount.sellAmount ? amount.sellTokenAmount : undefined}
      chainId={buyChainId} setChain={setBuyChainId} buy={buyToken}
      slippage={slippageBps} setSlippage={setSlippageBps}
      onSingle={({ token, amount: value, nativeMax: max }, percent) => {
        handlePickerSelection(token.chainId, token, "sell");
        amount.setIsMaxMode(!!max);
        amount.setSellAmount(value);
        amount.setSliderValue(percent);
        setMultiple(false);
      }}
      onBack={() => setMultiple(false)} onDone={onSwapInitiated} />;
  }
  if (picker) {
    const selectedIsBuy = picker.side === "buy";
    return (
      <BridgeChainTokenModal
        isOpen
        onClose={() => setPicker(null)}
        mode={picker.side}
        initialPanel={picker.panel}
        accountType={accountType}
        initialChainId={selectedIsBuy ? buyChainId : sellChainId}
        selectedTokenAddress={
          selectedIsBuy
            ? buyToken.buyTokenAddress || undefined
            : sellToken
              ? to0xToken(sellToken)
              : undefined
        }
        selectedTokenChainId={selectedIsBuy ? buyChainId : sellChainId}
        onSelect={handlePickerSelection}
        onSelectChain={(chainId) => handlePickerSelection(chainId, null)}
        fromAddress={fromAddress}
        holdingsAllChains={holdingsAllChains}
        selectableChainIds={selectableChainIds}
      />
    );
  }
  return (
    <SwapFormScreen tier={tier} recipientField={destination.field}
      onStake={onStake}
      onAddTokens={multiSigner && !prepared.isSubmitting ? () => setMultiple(true) : undefined}
      fromAddress={fromAddress}
      accountType={accountType}
      sellToken={sellToken}
      sellChainId={sellChainId}
      sellAmount={amount.sellAmount}
      sellTokenAmount={amount.sellTokenAmount}
      isUsdMode={amount.isUsdMode}
      hasPrice={amount.hasPrice}
      sellBalance={amount.sellBalance}
      sliderValue={amount.sliderValue}
      sellAmountNumber={sellAmountNumber}
      insufficientBalance={insufficientBalance}
      buyTokenInfo={buyToken.buyTokenInfo}
      buyTokenAddress={buyToken.buyTokenAddress}
      buyTokenLogoURI={buyToken.buyTokenLogoURI}
      buyChainId={buyChainId}
      buyTokenPriceUsd={buyToken.buyTokenPriceUsd}
      unifiedBuyAmount={unifiedBuyAmount}
      outputUsd={outputUsd}
      priceImpact={priceImpact}
      priceImpactDecision={priceImpactDecision}
      quote={quotes.quote}
      bridgeQuote={quotes.bridgeQuote}
      quoteLoading={quotes.quoteLoading}
      quoteError={quotes.quoteError}
      isBridge={isBridge}
      destNativeInfo={quotes.destNativeInfo}
      slippageBps={slippageBps}
      sourceNativeSymbol={
        getNativeAssetMeta(sellChainId, networksInfo)?.symbol ?? "ETH"
      }
      sourceNativePriceUsd={sourceNative?.priceUsd}
      isSubmitting={prepared.isSubmitting}
      canSwap={canSwap && !prepared.isSubmitting && !priceImpactDecision.blocked}
      onBack={onBack}
      onOpenSellChainPicker={() => setPicker({ side: "sell", panel: "chains" })}
      onOpenSellTokenPicker={() => setPicker({ side: "sell", panel: "tokens" })}
      onOpenBuyChainPicker={() => setPicker({ side: "buy", panel: "chains" })}
      onOpenBuyTokenPicker={() => setPicker({ side: "buy", panel: "tokens" })}
      onFlip={handleFlip}
      onToggleMode={amount.toggleMode}
      onAmountChange={(value) => {
        amount.setIsMaxMode(false);
        amount.setSellAmount(value);
        amount.syncSliderFromAmount(value);
      }}
      onMax={() => {
        amount.setSliderValue(100);
        amount.setAmountFromSlider(100);
      }}
      onSliderChange={(value) => {
        amount.setSliderValue(value);
        amount.setAmountFromSlider(value);
      }}
      onUseDestinationNative={() => {
        const native = quotes.destNativeInfo;
        if (!native) return;
        buyToken.setKnownBuyToken(NATIVE_TOKEN_ADDRESS, native, native.logoUrl);
        quotes.clearQuotes();
        quotes.setQuoteError(null);
      }}
      onSlippageChange={setSlippageBps}
      onPrepare={() => {
        if (!canSwap || prepared.isSubmitting || priceImpactDecision.blocked) return;
        void prepared.stagePlan();
      }}
    />
  );
}
export default memo(SwapView);
