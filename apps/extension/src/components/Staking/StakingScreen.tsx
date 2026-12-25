import { cachedShares, clearShares } from "./hooks/rankBalance";
import { ChevronRightIcon } from "@chakra-ui/icons";
import { RankAvatarBadge, StakingTierRow } from "./FeeTiers";
import { feeTier } from "./model/feeTier";
import { hasAccountTypeCapability } from "@/chrome/hardware/accountCapabilities";
import { BunkerStakingReview } from "./BunkerStakingReview";
import { STAKING_CHAIN_ID } from "./constants";
import { useMemo, useState } from "react";
import { Box, Button, HStack, Spinner, Text, VStack } from "@chakra-ui/react";
import { FromAccountDisplay } from "@/components/FromAccountDisplay";
import { AppHeader, AppScreen, ScreenBody, StickyActionBar } from "@/components/ui";
import { useStakingState } from "./hooks/useStakingState";
import { useStakingController } from "./hooks/useStakingController";
import { useWchanPrice } from "./hooks/useWchanPrice";
import { useWchanApy } from "./hooks/useWchanApy";
import {
  activeBalance,
  amountFromPercentage,
  displayAmountFromToken,
  parseStakingAmount,
  percentageFromAmount,
  tokenAmountFromDisplay,
} from "./model/stakingModel";
import { StakingAmountPanel } from "./StakingAmountPanel";
import { StakingBalanceSummary } from "./StakingBalanceSummary";
import { StakingConditions } from "./StakingConditions";
import { StakingReviewScreen } from "./StakingReviewScreen";
import type { StakingMode, StakingScreenProps } from "./types";

export default function StakingScreen(props: StakingScreenProps) {
  return <AccountStakingScreen key={props.fromAddress} {...props} />;
}

function AccountStakingScreen(props: StakingScreenProps) {
  const [mode, setMode] = useState<StakingMode>("stake");
  const [amount, setAmount] = useState("");
  const [isUsdMode, setIsUsdMode] = useState(false);
  const [isMaxMode, setIsMaxMode] = useState(false);
  const priceUsd = useWchanPrice();
  const apy = useWchanApy();
  const tokenAmount = useMemo(
    () => tokenAmountFromDisplay(amount, isUsdMode, priceUsd),
    [amount, isUsdMode, priceUsd],
  );
  const requestedAmount = useMemo(() => parseStakingAmount(tokenAmount), [tokenAmount]);
  const onSubmitted = (txId?: string) => {
    clearShares();
    props.onTransactionInitiated(txId);
  };
  const controller = useStakingController({
    owner: props.fromAddress,
    accountId: props.accountId,
    accountType: props.accountType,
    bunkerChainId: props.bunkerAccount?.chainId,
    onTransactionInitiated: onSubmitted,
  });
  const staking = useStakingState(props.fromAddress, mode, requestedAmount, !!controller.plan);
  const tier = feeTier(staking.state?.stakedBalance ?? cachedShares(props.fromAddress));
  const balance = activeBalance(staking.state, mode);
  const parsedAmount = isMaxMode && balance > 0n ? balance : requestedAmount;
  const sliderValue = percentageFromAmount(parsedAmount, balance);
  const insufficient = Boolean(parsedAmount && parsedAmount > balance);
  const isImpersonator = props.accountType === "impersonator";
  const unavailableBunker = props.accountType === "safeBunker" && props.bunkerAccount?.chainId !== STAKING_CHAIN_ID;
  const unsupportedHardware = props.accountType === "trezor" ||
    (props.accountType === "gridplus" && !hasAccountTypeCapability(props.accountType, "directSwap"));
  const hardwareName = props.accountType === "gridplus" ? "GridPlus" : "Trezor";

  if (controller.plan && props.accountType === "safeBunker" && props.bunkerAccount) {
    return <BunkerStakingReview account={props.bunkerAccount} plan={controller.plan} priceUsd={priceUsd}
      isPopup={props.isPopup} onBack={controller.cancel} onSubmitted={onSubmitted} />;
  }
  if (controller.plan) {
    return (
      <StakingReviewScreen
        plan={controller.plan}
        owner={props.fromAddress}
        accountType={props.accountType}
        priceUsd={priceUsd}
        submitting={controller.submitting}
        onBack={controller.cancel}
        onConfirm={controller.confirm}
      />
    );
  }

  const changeMode = (nextMode: StakingMode) => {
    setMode(nextMode);
    setAmount("");
    setIsMaxMode(false);
  };
  const changePercentage = (percentage: number) => {
    setIsMaxMode(percentage === 100);
    setAmount(displayAmountFromToken(
      amountFromPercentage(balance, percentage),
      isUsdMode,
      priceUsd,
    ));
  };
  const toggleAmountMode = () => {
    if (!(priceUsd > 0)) return;
    const exactTokenAmount = isMaxMode && balance > 0n
      ? amountFromPercentage(balance, 100)
      : tokenAmount;
    setAmount(displayAmountFromToken(exactTokenAmount, !isUsdMode, priceUsd));
    setIsUsdMode((current) => !current);
  };
  const canReview = Boolean(
    parsedAmount &&
    parsedAmount > 0n &&
    parsedAmount <= balance &&
    staking.state &&
    !isImpersonator &&
    !unsupportedHardware && !unavailableBunker && !controller.submitting,
  );

  return (
    <AppScreen stickyActionClearance="118px">
      <AppHeader
        title="Stake WCHAN"
        onBack={controller.submitting ? undefined : props.onBack}
        trailing={props.fromAddress ? <FromAccountDisplay chainId={STAKING_CHAIN_ID} address={props.fromAddress}
          avatarBadge={tier && <RankAvatarBadge index={tier.index} />} /> : undefined}
      />
      <ScreenBody pt={4}>
        <VStack align="stretch" spacing={4}>
          <StakingTierRow apy={apy} tier={tier} />
          <StakingBalanceSummary
            state={staking.state}
            loading={staking.loading}
            claiming={controller.submitting}
            onClaim={() => !isImpersonator && !unsupportedHardware && !unavailableBunker && controller.prepare("claim", 0n, staking.state)}
            claimDisabled={isImpersonator || unsupportedHardware || unavailableBunker}
          />

          {props.onBuyWchan && !unavailableBunker && (
            <Button variant="ghost" w="full" justifyContent="space-between" px={3} h="42px"
              border="none" borderRadius="lg" bg="surface.raised" color="fg.primary"
              _hover={{ bg: "accent.highlight", color: "accentFg.highlight" }}
              _active={{ bg: "accent.highlight", color: "accentFg.highlight" }}
              rightIcon={<ChevronRightIcon boxSize={5} />} isDisabled={controller.submitting}
              onClick={props.onBuyWchan}>
              Buy WCHAN
            </Button>
          )}

          <HStack
            role="tablist"
            aria-label="Staking action"
            spacing={1}
            p={1}
            bg="surface.sunken"
            border="1px solid"
            borderColor="border.subtle"
            borderRadius="lg"
          >
            {(["stake", "unstake"] as const).map((tab) => {
              const selected = mode === tab;
              return (
                <Button
                  key={tab}
                  role="tab"
                  aria-selected={selected}
                  variant="ghost"
                  flex="1"
                  h="38px"
                  bg={selected ? "surface.raisedHover" : "transparent"}
                  color={selected ? "accent.highlight" : "fg.secondary"}
                  border={selected ? "1px solid" : "1px solid transparent"}
                  borderColor={selected ? "border.default" : "transparent"}
                  onClick={() => changeMode(tab)}
                  textTransform="capitalize"
                  _hover={{ bg: "surface.raisedHover", color: "fg.primary" }}
                >
                  {tab}
                </Button>
              );
            })}
          </HStack>

          <StakingAmountPanel
            mode={mode}
            amount={amount}
            tokenAmount={parsedAmount}
            isUsdMode={isUsdMode}
            priceUsd={priceUsd}
            balance={balance}
            previewAmount={staking.state?.previewAmount ?? null}
            sliderValue={sliderValue}
            insufficient={insufficient}
            disabled={controller.submitting || isImpersonator || unsupportedHardware || unavailableBunker}
            onAmountChange={(value) => {
              setIsMaxMode(false);
              setAmount(value);
            }}
            onToggleMode={toggleAmountMode}
            onPercentageChange={changePercentage}
          />

          <StakingConditions mode={mode} state={staking.state} />

          {unavailableBunker && <Text fontSize="xs" color="fg.secondary">Staking requires a Bunker on Base.</Text>}

          {staking.error && (
            <Box px={3} py={2.5} bg="status.error.bg" color="status.error.fg" border="1px solid" borderColor="status.error.border" borderRadius="lg">
              <Text fontSize="xs" fontWeight="600">{staking.error}</Text>
            </Box>
          )}

          {isImpersonator && (
            <Box px={3} py={2.5} bg="status.info.bg" color="status.info.fg" border="1px solid" borderColor="status.info.border" borderRadius="lg">
              <Text fontSize="xs" fontWeight="600">
                View-only accounts can inspect staking balances but cannot stake, unstake, or claim.
              </Text>
            </Box>
          )}
          {unsupportedHardware && (
            <Box px={3} py={2.5} bg="status.info.bg" color="status.info.fg" border="1px solid" borderColor="status.info.border" borderRadius="lg">
              <Text fontSize="xs" fontWeight="600">
                Built-in staking is not supported for {hardwareName} accounts. Use the staking dapp and approve its normal transaction request.
              </Text>
            </Box>
          )}
        </VStack>
      </ScreenBody>
      <StickyActionBar
        summary={staking.loading && !staking.state ? (
          <HStack justify="center"><Spinner size="xs" /><Text fontSize="xs" color="fg.secondary">Loading Base balances…</Text></HStack>
        ) : undefined}
        primaryAction={
          <Button
            variant="brand"
            onClick={() => parsedAmount && controller.prepare(mode, parsedAmount, staking.state)}
            isLoading={controller.submitting}
            isDisabled={!canReview}
          >
            {!amount ? "Enter an amount" : `Review ${mode}`}
          </Button>
        }
      />
    </AppScreen>
  );
}
