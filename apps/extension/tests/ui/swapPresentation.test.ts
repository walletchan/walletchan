import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { reviewedRate, summarizeRates, hasZeroSwapFee, swapFeePercent, feePercentFromBps, bridgeExtraValue } from "../../src/components/Swap/quotedFee";

const readSwapSource = (file: string) =>
  readFile(new URL(`../../src/components/Swap/${file}`, import.meta.url), "utf8");

test("Swap uses a compact amber wallet-sized intent form", async () => {
  const [form, sell, buy, controls, fields, confirmation, multiGas] = await Promise.all([
    readSwapSource("SwapFormScreen.tsx"),
    readSwapSource("SellTokenCard.tsx"),
    readSwapSource("BuyTokenCard.tsx"),
    readSwapSource("../shared/AssetSelector.tsx"),
    readSwapSource("../shared/AmountControls.tsx"),
    readSwapSource("SwapConfirmation.tsx"),
    readFile(
      new URL("../../src/components/MultiTxGasEstimateDisplay.tsx", import.meta.url),
      "utf8",
    ),
  ]);

  assert.match(form, /<Box position="relative">[\s\S]*?<SellTokenCard[\s\S]*?<BuyTokenCard/u);
  assert.match(form, /variant="brand"[\s\S]*?Review bridge[\s\S]*?Review swap/u);
  assert.match(form, /bg="accent\.highlight"[\s\S]*?aria-label="Swap direction"|aria-label="Swap direction"[\s\S]*?bg="accent\.highlight"/u);
  assert.match(form, /aria-label="Swap direction"[\s\S]*?minW="46px"[\s\S]*?w="46px"/u);
  assert.match(
    form,
    /"&:not\(:disabled\):hover svg": \{[\s\S]*?transform: "rotate\(180deg\)"/u,
  );
  assert.match(form, /@media \(prefers-reduced-motion: reduce\)/u);
  assert.doesNotMatch(form, /_hover=\{\{[\s\S]*?transform: "translateY\(-1px\)"/u);
  assert.match(form, /title="Swap"/u);
  assert.match(fields, /<SliderFilledTrack bg="accent\.highlight" \/>/u);
  assert.match(fields, /boxSize: "16px"[\s\S]*?borderRadius: "md"/u);
  assert.match(fields, /boxSize="24px"/u);
  assert.match(sell, />\s*You pay\s*<\/Text>\s*<AddTokensButton label="Swap multiple"/u);
  assert.match(sell, /<AssetSelector[\s\S]*?<AmountEntry[\s\S]*?sliderLabel="Percentage of balance to swap"[\s\S]*?<\/AssetSelector>/u);
  assert.match(fields, /<AdaptiveAmountInput[\s\S]*?<BalanceSlider[\s\S]*?<AdaptiveBalance/u);
  assert.match(fields, /<AdaptiveAmountInput[\s\S]*?inputMode="decimal"[\s\S]*?onClick=\{onToggleMode\}[\s\S]*?MAX/u);
  assert.doesNotMatch(sell, /rightIcon=\{<SwapArrowIcon/u);
  assert.match(buy, />\s*You receive\s*</u);
  assert.match(buy, /<AdaptiveAmountInput[\s\S]*?isReadOnly/u);
  assert.match(fields, /containerType: "inline-size"[\s\S]*?_readOnly=\{\{ color: "fg\.primary"/u);
  assert.match(buy, /hasQuote && outputUsd > 0[\s\S]*?formatUsd\(outputUsd\)/u);
  assert.match(buy, /formatUsd\(outputUsd\)[\s\S]*?<\/HStack>\s*\{showImpact &&[\s\S]*?textAlign="right"[\s\S]*?better than market[\s\S]*?<\/AssetSelector>/u);
  assert.match(buy, /quoteLoading && !unifiedBuyAmount[\s\S]*?role="status"[\s\S]*?justify="center"[\s\S]*?<LoadingDots[\s\S]*?Finding the best route/u);
  assert.match(form, /_disabled=\{\{[\s\S]*?bg: "surface\.raised"[\s\S]*?_hover:/u);
  assert.match(form, /onClick=\{props\.onFlip\}[\s\S]*?isDisabled=\{props\.isSubmitting\}/u);
  assert.doesNotMatch(form, /isDisabled=\{!props\.buyTokenInfo\}/u);
  assert.match(controls, /getResolvedChainById\(chainId, networksInfo\)/u);
  for (const side of [sell, buy]) {
    assert.match(side, /<AssetSelector[\s\S]*?onOpenChainPicker=\{onOpenChainPicker\}/u);
    assert.match(side, /onOpenTokenPicker=\{onOpenTokenPicker\}/u);
  }
  assert.match(controls, /onClick=\{onOpenTokenPicker\}[\s\S]*?onClick=\{onOpenChainPicker\}/u);
  assert.match(controls, /token\?\.symbol \|\| "Select token"/u);
  assert.match(controls, /Change network, currently \$\{networkLabel\}/u);
  assert.match(controls, /getChainEnvironmentLabel\(chainId, chainName\)/u);
  assert.doesNotMatch(controls, /maxW="110px"/u);
  assert.match(
    confirmation,
    /<AppHeader[\s\S]*?title=\{titleLabel\}[\s\S]*?onBack=\{onCancel\}[\s\S]*?isBackDisabled=\{isSubmitting\}/u,
  );
  assert.match(confirmation, /isBridge \? "Bridge Overview" : "Swap Overview"/u);
  assert.match(confirmation, /as="h2"[\s\S]*?\{overviewLabel\}[\s\S]*?Swap summary card/u);
  assert.doesNotMatch(confirmation, /Confirmation banner/u);
  assert.match(confirmation, /You get \(est\.\)/u);
  assert.match(await readSwapSource("SwapConfirmationActions.tsx"), /<Button[\s\S]*?variant="brand"[\s\S]*?\{titleLabel\}/u);
  assert.match(await readSwapSource("SwapConfirmationActions.tsx"), /<StickyActionBar/u);
  assert.match(await readSwapSource("SwapConfirmationActions.tsx"), /<SwapDecisionSummary/u);
  const disclosure = await readSwapSource("TransactionsDisclosure.tsx");
  assert.match(disclosure, /const \[transactionsExpanded, setTransactionsExpanded\] = useState\(false\)/u);
  assert.match(disclosure, /unmountOnExit = false/u);
  assert.match(disclosure, /in=\{transactionsExpanded\}[\s\S]*?unmountOnExit=\{unmountOnExit\}[\s\S]*?\{children\}/u);
  assert.match(confirmation, /<TransactionsDisclosure isBatched=\{isBatched\}>[\s\S]*?\{transactionDetails\}[\s\S]*?transactions\.map/u);
  assert.match(
    disclosure,
    /aria-controls="swap-transactions"[\s\S]*?<Collapse[\s\S]*?id="swap-transactions"[\s\S]*?in=\{transactionsExpanded\}/u,
  );
  assert.match(
    confirmation,
    /display=\{embedded \? "block" : "flex"\}[\s\S]*?flexDirection="column"[\s\S]*?overflowY=\{embedded \? "visible" : "auto"\}[\s\S]*?<VStack[^>]*my="auto" flexShrink=\{0\}/u,
    "Center the overview in the available scroll area without shrinking its contents",
  );
  assert.doesNotMatch(confirmation, /pt=\{[^}]*\d+vh/u);
  assert.doesNotMatch(confirmation, />\s*ATOMIC\s*</u);
  assert.doesNotMatch(confirmation, />\s*SEQUENTIAL\s*</u);
  assert.match(confirmation, /!feeRpc && <SwapNetworkRow/u);
  assert.match(confirmation, /<SwapConfirmationActions[\s\S]*?feeRpc=\{feeRpc\}/u);
  assert.match(await readSwapSource("SwapDecisionSummary.tsx"), /<MultiTxGasEstimateDisplay\s+feeRpc=\{feeRpc\}/u);
  assert.match(multiGas, /<NetworkFeeRow[^>]*>\{feeRpc\}\{picker\}/u);
  const network = await readSwapSource("SwapSubmissionRoute.tsx");
  assert.match(network, /<RescueRpcSettings swap[\s\S]*?chain.swapUseRpc \? "Public" : "Private"/u);
  assert.match(
    network,
    /<RequestChainContext chainId=\{chainId\} chainName=\{chainName\} showPreposition=\{false\} \/>/u,
  );
  assert.doesNotMatch(confirmation, /bg="whiteAlpha\.900"/u);
  assert.match(
    confirmation,
    /bg=\{isDarkTheme \? "surface\.raisedHover" : accent\}[\s\S]*?color=\{isDarkTheme \? "accent\.highlight" : accentFg\}/u,
  );
  assert.match(multiGas, /import \{ GasFeePopover \} from "@\/components\/GasEstimate\/GasFeePopover"/u);
  assert.match(multiGas, /<GasFeePopover[\s\S]*?fallbackContent=/u);
  assert.doesNotMatch(multiGas, /import \{ GasFeeTrigger \}/u);
  assert.match(
    multiGas,
    /if \(isLocalSigningAccount\) \{[\s\S]*?setPassthroughEstimates\(passthrough\)[\s\S]*?setEditedGasLimits/u,
  );
  assert.doesNotMatch(multiGas, /if \(isLocalSigningAccount && batchedTx\)/u);
});

test("view-only Swap stages review and gates execution on the selected developer RPC", async () => {
  const [view, preparation, policy] = await Promise.all([
    readSwapSource("SwapView.tsx"),
    readSwapSource("usePreparedSwap.ts"),
    readSwapSource("useImpersonatedSwapPolicy.ts"),
  ]);

  assert.doesNotMatch(view, /accountType !== "impersonator"/u);
  assert.doesNotMatch(preparation, /accountType === "impersonator"/u);
  assert.match(view, /useImpersonatedSwapPolicy/u);
  assert.match(
    view,
    /accountType === "impersonator"[\s\S]*?!canSendImpersonatedTransaction/u,
  );
  assert.match(
    await readSwapSource("SwapConfirmationActions.tsx"),
    /isConfirmDisabled \|\|[\s\S]*?feePaymentToken === "native" && !isNativeGasValid[\s\S]*?feePaymentToken !== "native"/u,
  );
  assert.match(policy, /allowsImpersonatedTransactions\(chainId, rpcUrl\)/u);
});

test("Swap keeps custom slippage behind a compact settings control", async () => {
  const [section, settings, sameChainQuote, bridgeQuote, preference] = await Promise.all([
    readSwapSource("SwapQuoteSection.tsx"),
    readSwapSource("SlippageSettings.tsx"),
    readSwapSource("SwapQuoteDisplay.tsx"),
    readSwapSource("BridgeQuoteDisplay.tsx"),
    readSwapSource("useSwapSlippage.ts"),
  ]);

  assert.doesNotMatch(section, /Finding the best route/u);
  assert.doesNotMatch(section, /<SlippageSettings/u);
  assert.match(await readSwapSource("BuyTokenCard.tsx"), /You receive[\s\S]*?<SlippageSettings[\s\S]*?<\/HStack>/u);
  for (const file of ["SwapFormScreen.tsx", "../MultiToken/MultiTokenFlow.tsx"]) {
    assert.match(await readSwapSource(file), /<BuyTokenCard[\s\S]*?<FeeRankTrigger[^>]*onStake=\{props.onStake\}/u);
  }
  assert.match(await readSwapSource("../Staking/FeeTiers.tsx"), /onClick=\{onOpen\}[\s\S]*?<FeeTierDrawer/u);
  assert.match(settings, /Slippage \{displayPercent\}%/u);
  assert.match(settings, /Custom tolerance/u);
  assert.match(settings, /SLIPPAGE_PRESETS\.map/u);
  assert.match(settings, /variant=\{isSelected \? "brand" : "outline"\}/u);
  for (const quote of [sameChainQuote, bridgeQuote]) {
    assert.match(quote, /<MinimumReceived/u);
  }
  const minimum = await readSwapSource("MinimumReceived.tsx");
  assert.match(minimum, /gridTemplateColumns="max-content minmax\(0, 1fr\) 16px"/u);
  assert.doesNotMatch(minimum, /noOfLines=\{1\}/u);
  assert.match(minimum, /<Collapse in=\{isOpen\}/u);
  assert.match(minimum, /Minimum received/u);
  assert.match(minimum, /formatQuoteSummaryAmount\(minBuyAmount\)/u);
  assert.match(preference, /useState\(initialSlippageBps \?\? DEFAULT_SLIPPAGE_BPS\)/u);
  assert.match(
    preference,
    /chrome\.storage\.sync\.get\("swapSlippageBps"[\s\S]*?setSlippageBpsState\(stored\)/u,
  );
});

test("Swap separates the shared searchable network browser from token discovery", async () => {
  const [picker, view] = await Promise.all([
    readSwapSource("BridgeChainTokenPickerScreen.tsx"),
    readSwapSource("SwapView.tsx"),
  ]);

  assert.match(picker, /panel === "chains"/u);
  assert.match(picker, /<NetworkSelectorScreen/u);
  assert.match(picker, /isFunded: fundedChainIds\.has\(chain\.chainId\)/u);
  const results = await readSwapSource("TokenPickerContent.tsx");
  assert.match(picker, /chainTotals\.get\(chain\.chainId\)/u);
  assert.match(picker, /<TokenPickerContent[\s\S]*?chainId=\{currentChainId\}/u);
  assert.doesNotMatch(results, /FullScreenPickerScopes|Your tokens on |Tokens on /u);
  assert.match(results, /<FullScreenPickerSearch[\s\S]*?hideLabel/u);
  assert.match(results, /label="Your tokens"[\s\S]*?"More tokens"/u);
  assert.match(results, /aria-pressed=\{selected\}[\s\S]*?selected && <CheckIcon/u);
  assert.match(results, /<TokenPageControls/u);
  assert.match(view, /panel: "chains"/u);
  assert.match(view, /panel: "tokens"/u);
});

test("Swap initializes a generic entry from the cached top portfolio token", async () => {
  const [view, data, utils] = await Promise.all([
    readSwapSource("SwapView.tsx"),
    readSwapSource("useSellTokenData.ts"),
    readSwapSource("swapViewUtils.ts"),
  ]);

  const picker = await readSwapSource("../Portfolio/Holdings/pickerHoldings.ts");
  assert.match(data, /loadPickerHoldings\(/u);
  assert.match(picker, /selectPortfolioTokensForInteraction\(/u);
  assert.match(data, /setHoldingsAllChains\(interactiveTokens\)/u);
  assert.match(picker, /enrich: false/u);
  assert.match(view, /pinnedIds === null/u);
  assert.match(view, /pickDefaultSwapSellToken\(holdingsAllChains, undefined, eligibleIds, pinnedIds\)/u);
  assert.match(view, /setSellChainId\(cachedTopToken\.chainId\)/u);
  assert.match(view, /setBuyChainId\(cachedTopToken\.chainId\)/u);
  assert.match(view, /resolveInitialSwapChainId\(initialChainId, initialSellToken, bunkerAccount\?\.chainId\)/u);
  assert.match(utils, /initialSellToken &&[\s\S]*?SWAP_SUPPORTED_CHAIN_IDS\.has\(initialSellToken\.chainId\)/u);
  assert.doesNotMatch(view, /if \(!buyToken\.buyTokenInfo \|\| !buyToken\.buyTokenAddress\) return/u);
  assert.match(view, /buildFlippedSellToken\(\{/u);
  assert.match(utils, /if \(!args\.buyTokenInfo \|\| !address\) return null/u);
  assert.match(view, /setSellChainId\(buyChainId\)[\s\S]*?setBuyChainId\(previousSellChainId\)/u);
});

test("asset-row Swap renders its sell token before portfolio hydration", async () => {
  const data = await readSwapSource("useSellTokenData.ts");

  assert.match(
    data,
    /const \[sellToken, setSellToken\] = useState<PortfolioToken \| null>\(\s*initialSellToken \?\? null,\s*\)/u,
  );
  assert.match(data, /const initialSellTokenRef = useRef\(initialSellToken\)/u);
  assert.doesNotMatch(
    data,
    /const \[sellToken, setSellToken\] = useState<PortfolioToken \| null>\(null\)/u,
  );
});

test("Swap displays the active account tier and keeps tier selection out of confirmation", async () => {
  const [form, preview, confirmation] = await Promise.all([
    readSwapSource("SwapFormScreen.tsx"),
    readSwapSource("../Staking/FeeTiers.tsx"),
    readSwapSource("SwapConfirmation.tsx"),
  ]);
  assert.match(await readSwapSource("SwapView.tsx"), /useSwapFeeTier\(multiple \? "" : fromAddress\)/u);
  assert.match(preview, /onClick=\{onStake\}/u);
  assert.match(form, /onStake=\{props.onStake\}/u);
  assert.match(preview, /aria-current=\{selected/u);
  assert.doesNotMatch(preview, /chrome\.|localStorage|fetch\(|onSubmit/u);
  assert.doesNotMatch(confirmation, /FeeTierDrawer|rankIndex/u);
  for (const index of [0, 1, 2, 3]) {
    const art = await readFile(new URL(`../../public/fee-ranks/${index}.webp`, import.meta.url));
    assert.equal(art.toString("ascii", 8, 12), "WEBP");
  }
});

test("Swap and bridge rows use the quoted rate including zero and fractional percentages", () => {
  const quote = { sellAmount: "20000", buyAmount: "4000", buyToken: "0xAB" };
  const fee = (token: string) => ({ integratorFee: { amount: "10", token, type: "volume" } });
  assert.equal(swapFeePercent({ ...quote, fees: fee("0xab") }), "0.25");
  assert.equal(swapFeePercent({ ...quote, fees: fee("0xcd") }), "0.05");
  assert.equal(swapFeePercent({ ...quote, fees: {} }), "0.00");
  assert.equal(feePercentFromBps({ feeBps: "30" }), "0.30");
  assert.equal(feePercentFromBps({ feeBps: "0" }), "0.00");
  assert.equal(feePercentFromBps({}), null);
});

test("Swap form and review agree when the fee rounds to a whole token unit", () => {
  const fee = { amount: "1", token: "0xcd", type: "volume" };
  const quote = { sellAmount: "300", buyAmount: "400", buyToken: "0xab", feeBps: "40",
    fees: { integratorFee: fee } };
  for (const display of [swapFeePercent, (q: typeof quote) => reviewedRate(q, false)]) {
    assert.equal(display(quote), "0.40");
    assert.equal(display({ ...quote, fees: { integratorFee: { ...fee, amount: "0" } } }), "0.00");
  }
  assert.equal(swapFeePercent({ ...quote, fees: {} }), "0.00");
  assert.equal(swapFeePercent({ ...quote, feeBps: undefined }), "0.33");
});

test("Bridge Fee excludes native principal and preserves extra native payments", () => {
  const amount = "4190710000000000";
  const eth = { token: { address: "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE" }, amount };
  assert.equal(bridgeExtraValue(amount, eth), 0n);
  assert.equal(bridgeExtraValue("0x" + (BigInt(amount) + 123n).toString(16), eth), 123n);
  assert.equal(bridgeExtraValue("1", eth), 0n);
  assert.equal(bridgeExtraValue(amount, { ...eth, amount: "" }), 0n);
  assert.equal(bridgeExtraValue("invalid", eth), 0n);
  const usdc = { token: { address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913" }, amount: "6470000" };
  assert.equal(bridgeExtraValue("123", usdc), 123n);
  assert.equal(bridgeExtraValue("0", usdc), 0n);
});

test("multi-token swaps display the account tier without a route rate override", async () => {
  const form = await readSwapSource("../MultiToken/MultiTokenFlow.tsx");
  assert.match(form, /<FeeRankTrigger tier=\{tier\} onStake=\{props.onStake\} \/>/u);
});

test("zero fee labels follow each quote, including custom WCHAN and wrapped native routes", () => {
  assert.equal(hasZeroSwapFee({ fees: {} }), true);
  const quote = (amount: string) => ({ fees: { integratorFee: { amount, token: "0xab", type: "volume" } } });
  assert.equal(hasZeroSwapFee(quote("0")), true);
  assert.equal(hasZeroSwapFee(quote("1")), false);
  assert.equal(hasZeroSwapFee(quote("")), false);
});

test("multi-swap review summarizes the firm rate and identifies only exempt legs", () => {
  const quote = { feeBps: "30", fees: {}, buyToken: "0xab", buyAmount: "1000", sellAmount: "2000" };
  const free = reviewedRate(quote, false);
  const bridge = reviewedRate(quote, true);
  const paid = reviewedRate({ ...quote,
    fees: { integratorFee: { token: "0xab", amount: "3", type: "volume" } },
  }, false);
  assert.equal(free, "0.00");
  assert.equal(paid, "0.30");
  assert.equal(summarizeRates([free, paid]), "0.30");
  assert.equal(summarizeRates([bridge, paid]), "0.30");
  assert.equal(summarizeRates([free, free]), "0.00");
  assert.equal(summarizeRates([null, paid]), null);
  assert.equal(summarizeRates([]), null);
});
