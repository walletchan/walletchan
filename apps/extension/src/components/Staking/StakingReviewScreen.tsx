import { BASESCAN_URL } from "@/constants/externalUrls";
import { Box, Button, HStack, Text, VStack } from "@chakra-ui/react";
import { useCallback, useState } from "react";
import { formatUnits } from "viem";
import { GroupGas, reviewDelegate, type GroupFees } from "@/components/MultiToken/GroupGas";
import { HardwareAccountSigningStatus } from "@/components/HardwareWallet/HardwareAccountSigningStatus";
import SmartAccountSetupBanner from "@/components/SmartAccountSetupBanner";
import { RequestChainContext } from "@/components/RequestConfirmation/EstimatedChangesHeading";
import { AppHeader, AppScreen, ScreenBody, StickyActionBar } from "@/components/ui";
import { formatUsd } from "@/lib/currencyFormatUtils";
import { formatStakingAmount } from "./model/stakingFormatting";
import { STAKING_CHAIN_ID, STAKING_CHAIN_NAME } from "./constants";
import type { PreparedStakingPlan, StakingAccountType } from "./types";

export function StakingReviewScreen(props: {
  embedded?: boolean;
  plan: PreparedStakingPlan;
  owner: string;
  accountType: StakingAccountType;
  priceUsd: number;
  submitting: boolean;
  onBack: () => void;
  onConfirm: (fees: GroupFees) => void;
}) {
  const [fees, setFees] = useState<GroupFees | null>(null);
  const onFees = useCallback((_: number, next: GroupFees) => setFees(next), []);
  const { signer } = props.plan;
  const isBatched = props.plan.transactions.length > 1 &&
    (!!props.plan.batchTx || !!props.plan.bunkerRequestId || fees?.feePaymentToken === "token");
  const delegate = reviewDelegate(props.plan.delegation, fees);
  const actionLabel = props.plan.action === "claim"
    ? "Claim rewards"
    : props.plan.action === "stake"
      ? "Stake WCHAN"
      : "Unstake WCHAN";
  const unit = props.plan.action === "unstake" ? "sWCHAN" : "WCHAN";
  const amountUsd = props.priceUsd > 0
    ? formatUsd(Number(formatUnits(props.plan.amount, 18)) * props.priceUsd)
    : null;

  return (
    <AppScreen h={props.embedded ? "auto" : undefined} stickyActionClearance={props.embedded ? "none" : 4}>
      {!props.embedded && <AppHeader title={`Review ${props.plan.action}`} onBack={props.onBack} isBackDisabled={props.submitting} />}
      <ScreenBody pt={props.embedded ? 0 : 4}>
        <VStack align="stretch" spacing={4}>
          <Box bg="surface.raised" border="1px solid" borderColor="border.default" borderRadius="lg" overflow="hidden">
            <VStack align="stretch" spacing={1} px={3} py={3}>
              <Text fontSize="xs" color="fg.secondary">{actionLabel}</Text>
              {props.plan.action !== "claim" && (
                <HStack justify="space-between" align="baseline" spacing={3}>
                  <Text fontFamily="mono" fontSize="lg" fontWeight="700">
                    {formatStakingAmount(props.plan.amount)} {unit}
                  </Text>
                  {amountUsd && (
                    <Text fontFamily="mono" fontSize="xs" color="fg.secondary" flexShrink={0}>
                      {amountUsd}
                    </Text>
                  )}
                </HStack>
              )}
            </VStack>
            <HStack px={3} py={2.5} justify="space-between" borderTop="1px solid" borderColor="border.subtle">
              <Text fontSize="xs" color="fg.secondary">Network</Text>
              <RequestChainContext chainId={STAKING_CHAIN_ID} chainName={STAKING_CHAIN_NAME} showPreposition={false} />
            </HStack>
          </Box>

          {delegate && (
            <SmartAccountSetupBanner
              delegate={delegate}
              onchainDelegate={props.plan.delegation?.onchainDelegate ?? null}
              explorerUrl={BASESCAN_URL}
            />
          )}

          <Box>
            <Text mb={2} fontSize="xs" color="fg.secondary" fontWeight="600">
              Transactions{isBatched ? " (batched)" : ""}
            </Text>
            <VStack align="stretch" spacing={0} bg="surface.raised" border="1px solid" borderColor="border.default" borderRadius="lg" overflow="hidden">
              {props.plan.transactions.map((entry, index) => (
                <HStack key={`${entry.origin}-${index}`} px={3} py={2.5} borderTop={index ? "1px solid" : undefined} borderColor="border.subtle">
                  <Box boxSize="22px" borderRadius="md" bg="surface.raisedHover" display="grid" placeItems="center" color="accent.highlight" fontSize="xs" fontWeight="800">
                    {index + 1}
                  </Box>
                  <Text flex="1" minW={0} fontSize="sm" fontWeight="600" noOfLines={1}>{entry.origin}</Text>
                  <Text fontFamily="mono" fontSize="2xs" color="fg.muted">
                    {entry.tx.to?.slice(0, 6)}…{entry.tx.to?.slice(-4)}
                  </Text>
                </HStack>
              ))}
            </VStack>
          </Box>

          {(props.accountType === "ledger" || props.accountType === "keycardShell") && props.plan.transactions.length > 1 && !isBatched && (
            <Text fontSize="xs" color="fg.secondary">
              Your {props.accountType === "ledger" ? "Ledger" : "Keycard Shell"} will ask you to review each transaction in order.
            </Text>
          )}
        </VStack>
      </ScreenBody>
      {!props.embedded && signer && <StickyActionBar
        summary={<GroupGas
          group={{ ...props.plan, chainId: STAKING_CHAIN_ID, chainName: STAKING_CHAIN_NAME, legs: [] }}
          signer={signer} single busy={props.submitting} onChange={onFees} onRefreshQuote={props.onBack}
        />}
        notice={props.submitting && <HardwareAccountSigningStatus accountType={signer.accountType} active />}
        secondaryAction={<Button variant="secondary" onClick={props.onBack} isDisabled={props.submitting}>Back</Button>}
        primaryAction={
          <Button variant="brand" onClick={() => fees && props.onConfirm(fees)}
            isLoading={props.submitting} loadingText="Submitting…" isDisabled={!fees?.valid || props.submitting}>
            Confirm
          </Button>
        }
      />}
    </AppScreen>
  );
}
