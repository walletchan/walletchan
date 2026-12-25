import { useMemo, useRef, useState, type ReactNode } from "react";
import { Box, Button, Flex, HStack, Stack, Text } from "@chakra-ui/react";
import { ChevronDownIcon } from "@chakra-ui/icons";
import { formatUnits, maxUint256, parseUnits } from "viem";
import { BASE_USDC_ADDRESS } from "@walletchan/shared/contracts";
import type { Account } from "@/chrome/types";
import type { PortfolioToken } from "@/chrome/portfolio/api";
import type { GasEstimate } from "@/chrome/gasEstimation";
import { isDirectSigningAccount, type DirectSigningAccount } from "@/chrome/accounts/accountTypePolicy";
import { getChainConfig } from "@/constants/chainConfig";
import { USDC_LOGO_URL } from "@/constants/externalUrls";
import { formatUsd } from "@/lib/currencyFormatUtils";
import { DecisionAccountSelector } from "../RequestConfirmation/DecisionAccountSelector";
import { AdaptiveAmountInput, BalanceSlider } from "../shared/AmountControls";
import { AppHeader, AppScreen, ScreenBody, StickyActionBar } from "../ui";
import { SwapDecisionSummary } from "../Swap/SwapDecisionSummary";
import BridgeChainTokenModal from "../Swap/BridgeChainTokenModal";
import SwapConfirmation from "../Swap/SwapConfirmation";
import { ReviewMinimum } from "../Swap/ReviewDestination";
import { useSwapPriceImpactDecision } from "../Swap/useSwapPriceImpactDecision";
import { to0xToken } from "../Swap/swapViewUtils";
import { useSellTokenData } from "../Swap/useSellTokenData";
import type { FeePaymentQuoteSummary } from "../FeePaymentSelector";
import { HardwareAccountSigningStatus } from "../HardwareWallet/HardwareAccountSigningStatus";
import LoadingDots from "../LoadingDots";
import ChainIcon from "../ChainIcon";
import TokenLogo from "../TokenLogo";
import { useFundingQuote, type FundingQuote, type Submitted } from "./useFundingQuote";

const usdc: PortfolioToken = { contractAddress: BASE_USDC_ADDRESS, symbol: "USDC", decimals: 6, chainId: 8453,
  name: "USD Coin", balance: "0", balanceFormatted: "0", priceUsd: 1, valueUsd: 0, logoUrl: USDC_LOGO_URL };
const muted = { color: "fg.secondary", fontSize: "sm" };
const card = { bg: "surface.raised", borderWidth: "1px", borderColor: "border.default", borderRadius: "xl" };

type Props = { seedId?: string; accountId: string; accounts: Account[]; balance: bigint; back: () => void; submitted: Submitted };
export function TopUp(props: Props) {
  const [payer, select] = useState(props.accountId);
  const wallets = props.accounts.filter(isDirectSigningAccount).filter(a => !a.compromised);
  const owner = wallets.find(a => a.id === payer);
  if (!owner) return <AppHeader title="Top up" onBack={props.back} />;
  return <LiveTopUp {...props} key={payer} wallets={wallets} owner={owner} select={select} />;
}
type OwnerProps = Props & { wallets: DirectSigningAccount[]; owner: DirectSigningAccount; select: (id: string) => void };
function LiveTopUp(props: OwnerProps) {
  const [chainId, setChainId] = useState(8453);
  const { holdingsAllChains, sellToken, setSellToken } = useSellTokenData({
    fromAddress: props.owner.address, chainId, isSwapSupported: true, initialSellToken: usdc });
  const asset = sellToken ?? usdc;
  return <FundingForm {...props} asset={asset} key={asset.chainId + asset.contractAddress}
    picker={close => <BridgeChainTokenModal isOpen mode="sell" initialPanel="tokens"
      accountType={props.owner.type} initialChainId={chainId} selectedTokenAddress={to0xToken(asset)}
      selectedTokenChainId={asset.chainId} fromAddress={props.owner.address} holdingsAllChains={holdingsAllChains}
      onSelectChain={() => {}} onClose={close}
      onSelect={(id, token) => { setChainId(id); setSellToken(token); close(); }} />} />;
}

type FeeChoice = "native" | `0x${string}`;
type ReviewProps = ReturnType<typeof useFundingQuote> & { quote: FundingQuote; owner: DirectSigningAccount;
  fee: FeeChoice; setFee: (token: FeeChoice) => void; asset: PortfolioToken; back: () => void; cancel: () => void; max: boolean; setAmount: (value: string) => void };
function Decision({submissionError, fee, setFee, quote, owner, asset, confirm, sending, refresh, back, cancel, max, setAmount}: ReviewProps) {
  const [feeQuote, setFeeQuote] = useState<FeePaymentQuoteSummary | null>(null);
  // Bankr prices its own batch and does not emit a local gas estimate.
  const [valid, setValid] = useState(owner.type === "bankr" && !!quote.batchTx);
  const [gas, setGas] = useState<GasEstimate[]>();
  const { chainId } = asset;
  const amount = formatUnits(BigInt(quote.amount), asset.decimals);
  const sellUsd = Number(amount) * asset.priceUsd;
  const impact = useSwapPriceImpactDecision({ inputUsd: sellUsd, outputAmount: quote.output,
    buyTokenDecimals: 6, buyTokenPriceUsd: 1, quoteLoading: false, reviewContext: [quote.id] });
  const identity = { chainId, requestId: quote.id, fromAddress: owner.address, accountId: owner.id,
    accountType: owner.type, isBatched: !!quote.batchTx, onGasEstimates: setGas, onValidityChange: setValid };
  const txs = useMemo(() => quote.entries.map(entry => ({...entry, label: entry.origin})), [quote]);
  if (quote.kind !== "direct") return <SwapConfirmation {...identity} transactions={quote.entries}
    batchedTx={quote.batchTx ?? undefined}
    eip7702Delegate={quote.delegation?.needsAuth ? quote.delegation.delegate : undefined}
    eip7702OnchainDelegate={quote.delegation?.needsAuth ? quote.delegation.onchainDelegate : undefined}
    sellToken={asset} sellAmount={amount} sellUsd={sellUsd} firmQuote={quote.firmQuote}
    buyTokenInfo={usdc} buyAmount={quote.output} buyTokenDecimals={6} buyTokenLogoURI={USDC_LOGO_URL}
    buyUsd={impact.outputUsd} chainName={getChainConfig(chainId).name} impactReview={impact}
    bridgeMeta={quote.kind === "bridge" ? {destinationChainId: 8453, destinationChainName: "Base",
      routeName: quote.entries.at(-1)?.bridge?.routeName, estimatedTime: quote.estimatedTime} : undefined}
    destinationDetails={<><ReviewMinimum amount={formatUnits(BigInt(quote.minimum), 6) + " USDC"}/>
      <ReviewMinimum label="Recipient" amount="Gas Tank" /></>}
    submissionError={submissionError} isSubmitting={sending} onCancel={cancel} onRefreshQuote={refresh} isNativeGasValid={valid}
    onConfirm={(token, id) => { if (!impact.decision.blocked) void confirm(token, id, gas); }} />;
  const insufficient = fee !== "native" && feeQuote && feeQuote.tokenAddress.toLowerCase() === BASE_USDC_ADDRESS.toLowerCase()
    && BigInt(quote.amount) + BigInt(feeQuote.maximumTokenCost) > BigInt(feeQuote.tokenBalance);
  return <StickyActionBar notice={<><HardwareAccountSigningStatus accountType={owner.type} active={sending}/>
    {insufficient && <Text role="alert" fontSize="sm">Leave enough USDC for the network fee.
      {max && <Button variant="link" size="sm" ml={2} onClick={() => {
        const available = BigInt(feeQuote.tokenBalance) - BigInt(feeQuote.maximumTokenCost);
        if (available > 0n) setAmount(formatUnits(available, 6));
      }}>Adjust amount</Button>}</Text>}</>}
    summary={<SwapDecisionSummary {...identity} showSigner={false} transactions={txs} disabled={sending}
      feePaymentToken={fee} feePaymentQuote={feeQuote} onFeePaymentTokenChange={setFee}
      onFeePaymentQuoteChange={setFeeQuote} onRefreshQuote={refresh}/>}
    secondaryAction={<Button variant="secondary" isDisabled={sending} onClick={back}>Cancel</Button>}
    primaryAction={<Button variant="brand" isLoading={sending}
      isDisabled={fee === "native" ? !valid : !feeQuote?.quoteId || !feeQuote.sufficientBalance || !!insufficient}
      onClick={() => confirm(fee, feeQuote?.quoteId ?? null, gas)}>Top up</Button>} />;
}

export function FundingForm({ seedId, accountId, wallets, owner, select, asset, balance, back, submitted, initialAmount = "", picker }:
  OwnerProps & { asset: PortfolioToken; initialAmount?: string; picker: (close: () => void) => ReactNode }) {
  const [fee, setFee] = useState<FeeChoice>("native");
  const [amount, setAmount] = useState(initialAmount);
  const [screen, setScreen] = useState("form");
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const { chainId, decimals, symbol } = asset;
  const direct = chainId === 8453 && asset.contractAddress.toLowerCase() === BASE_USDC_ADDRESS.toLowerCase();
  const precision = Number.isInteger(decimals) && decimals >= 0 && decimals <= 255 && (!direct || decimals === 6);
  const available = precision && /^\d{1,78}(\.\d*)?$/.test(asset.balance) ? parseUnits(asset.balance, decimals) : 0n;
  const units = precision && /^\d{1,78}(\.\d*)?$/.test(amount) && (amount.split(".")[1]?.length ?? 0) <= decimals
    ? parseUnits(amount, decimals) : 0n;
  const valid = units > 0n && units <= maxUint256 && units <= available;
  const max = units === available;
  const state = useFundingQuote(accountId, owner, asset, valid ? String(units) : "", max, submitted, seedId);
  const {quote, error, sending} = state;
  const credit = Number(quote?.output ?? 0) / 1e6;
  const decision = quote && <Decision {...state} fee={fee} setFee={setFee} quote={quote} key={quote.id} owner={owner} asset={asset}
    cancel={() => setScreen("form")} back={back} max={max} setAmount={setAmount} />;
  if (screen === "review" && decision) return decision;
  if (screen === "review" && !error) return <AppScreen>
    <AppHeader title="Review top up" onBack={() => setScreen("form")} />
    <ScreenBody><Text role="status">Refreshing quote…</Text></ScreenBody>
  </AppScreen>;
  if (screen === "assets") return <>{picker(() => setScreen("form"))}</>;
  return <AppScreen ref={menuContainerRef}>
    <AppHeader title="Top up" onBack={sending ? undefined : back}/>
    <ScreenBody pt={3}><Stack spacing={3} as="fieldset" disabled={sending} minW={0}>
      <Flex justify="space-between" align="center">
        <Text {...muted}>From</Text>
        <DecisionAccountSelector accounts={wallets} selectedAccount={owner} chainId={chainId}
          label="From account" placement="bottom-end" menuContainerRef={menuContainerRef} onSelect={select}/>
      </Flex>
      <Box {...card} overflow="hidden">
        <Button variant="ghost" w="full" h="64px" px={3} pt={1} borderRadius={0} justifyContent="space-between"
          onClick={() => setScreen("assets")} rightIcon={<ChevronDownIcon/>}>
          <HStack spacing={2} flex={1} minW={0}>
            <TokenLogo symbol={symbol} logoUrl={asset.logoUrl} size="24px"/>
            <Text fontWeight="semibold" flex={1} textAlign="left" noOfLines={1}>{symbol}</Text>
            <ChainIcon chainId={chainId} size="16px"/>
            <Text {...muted} noOfLines={1}>{getChainConfig(chainId).name}</Text>
          </HStack>
        </Button>
        <Stack px={3} pb={3} spacing={2}>
          <HStack borderTopWidth="1px" borderColor="border.subtle" pt={1}>
            <AdaptiveAmountInput aria-label="Amount" inputMode="decimal" placeholder="0.0"
              value={max && quote ? formatUnits(BigInt(quote.amount), decimals) : amount}
              onChange={e => { setScreen("form"); setAmount(e.target.value); }}/>
            <Button variant="ghost" color="accent.secondary" size="sm" isDisabled={!available}
              onClick={() => setAmount(formatUnits(available, decimals))}>MAX</Button>
          </HStack>
          <BalanceSlider label="Amount percentage" sliderValue={valid ? Number(units * 100n / available) : 0}
            maxReady={available > 0n} onSliderChange={percent=>setAmount(formatUnits(available * BigInt(Math.round(percent)) / 100n, decimals))}/>
          <Text {...muted} fontSize="xs">Balance · {asset.balanceFormatted} {symbol}</Text>
        </Stack>
      </Box>
      {!valid && !/^0*(?:\.0*)?$/.test(amount) && <Text role="alert" color="chart.negative" fontSize="sm">{units > available ? "Insufficient balance." :
        "Enter a positive amount with up to " + decimals + " decimals."}</Text>}
      {!direct && (
        <Stack {...card} p={3} spacing={3}>
          <Text {...muted}>Gas Tank receives</Text>
          <HStack spacing={3}>
            <Box position="relative" boxSize="32px" flexShrink={0}>
              <TokenLogo symbol="USDC" logoUrl={USDC_LOGO_URL} size="32px"/>
              <Box position="absolute" bottom="-2px" right="-3px" borderRadius="full" borderWidth="2px" borderColor="surface.raised">
                <ChainIcon chainId={8453} size="15px"/>
              </Box>
            </Box>
            <Stack flex={1} spacing={0}>
              <Text fontWeight="semibold" fontSize="sm">USDC</Text>
              <Text {...muted} fontSize="xs">Base</Text>
            </Stack>
            {valid && !quote && !error ? <LoadingDots color="fg.muted" /> : (
              <Text fontSize="lg" fontWeight="medium" sx={{ fontVariantNumeric: "tabular-nums" }}
                title={quote ? credit + " USDC" : undefined}>
                {quote ? "≈ " + credit.toLocaleString("en-US", {
                  minimumFractionDigits: 2, maximumFractionDigits: credit < 0.01 ? 6 : 2,
                }) : "—"}
              </Text>
            )}
          </HStack>
        </Stack>
      )}
      {units > 0n && <Flex justify="space-between"><Text {...muted}>New tank balance</Text>
        <Text fontWeight="medium" fontSize="sm">{quote ? formatUsd(Number(balance + BigInt(quote.output))/1e6) : "—"}</Text></Flex>}
      {error && <Stack><Text role="alert" fontSize="sm">{error}</Text>
        <Button variant="secondary" size="sm" onClick={() => {setScreen("form"); state.refresh();}}>Refresh quote</Button></Stack>}
    </Stack></ScreenBody>
    {direct && decision ? decision : <StickyActionBar
      secondaryAction={<Button variant="secondary" onClick={back}>Cancel</Button>}
      primaryAction={<Button variant="brand" isDisabled={!quote} isLoading={valid && !quote && !error}
        onClick={() => setScreen("review")}>{direct ? "Top up" : chainId === 8453 ? "Review swap" : "Review bridge"}</Button>}/>}
  </AppScreen>;
}
