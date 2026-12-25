import { createContext, useContext } from "react";
import { CheckIcon, ChevronRightIcon, ExternalLinkIcon, RepeatIcon } from "@chakra-ui/icons";
import { Box, Button, HStack, Icon, Text, Tooltip, VStack } from "@chakra-ui/react";
import type { CompletedTransaction } from "@/chrome/txHistoryStorage";
import { FromAccountDisplay } from "@/components/FromAccountDisplay";
import ActivityExplorerActions from "../Activity/ActivityExplorerActions";
import { useActivityExplorers } from "../Activity/useActivityExplorers";
import TokenLogo from "@/components/TokenLogo";
import { formatEthExact, formatEthFee } from "@/lib/gasFormatUtils";
import { formatLocalTimestamp } from "./formatting";
import {
  formatErc20FeeDisplayAmount,
  getErc20FeeStatusLabel,
  type Erc20FeeDisplay,
} from "./feeDisplay";

export const UnlockRefillContext = createContext<(() => void) | undefined>(undefined);
export const RetrySwapContext = createContext<(() => void) | undefined>(undefined);

function ExpiredRequest({ origin, bridge }: { origin: string; bridge: boolean }) {
  const retrySwap = useContext(RetrySwapContext);
  if (retrySwap) {
    return (
      <VStack align="stretch" px={3} pb={3} spacing={2}>
        <Text color="fg.secondary" fontSize="xs">
          Gas refill successful. Retry to review a new {bridge ? "bridge" : "swap"} quote.
        </Text>
        <Button
          size="xs"
          variant="link"
          color="accent.highlight"
          alignSelf="flex-end"
          rightIcon={<RepeatIcon boxSize={3.5} aria-hidden />}
          iconSpacing={1}
          onClick={retrySwap}
        >
          Retry
        </Button>
      </VStack>
    );
  }
  let app: URL | undefined;
  try {
    const url = new URL(origin);
    if (url.protocol === "https:") app = url;
  } catch {
    // Internal transactions may have no web origin.
  }
  const destination = app?.origin;
  return (
    <VStack align="start" px={3} pb={3} spacing={2}>
      <Text color="fg.secondary" fontSize="xs">
        Gas refill successful. {app ? "Return to the dapp to retry your transaction." : "Start a new transaction to try again."}
      </Text>
      {destination && (
        <Button size="xs" variant="link" color="accent.highlight" maxW="100%"
          rightIcon={<ExternalLinkIcon boxSize={3} aria-hidden />} iconSpacing={1}
          onClick={() => void chrome.tabs.create({ url: destination })}>
          <Text isTruncated>Open {app?.host}</Text>
        </Button>
      )}
    </VStack>
  );
}

function RefillTransactions({ tx }: { tx: CompletedTransaction }) {
  // The refill has its own hashes. Never fall back to the original dapp transaction.
  const sourceChainId = 8453;
  const sameChain = tx.chainId === sourceChainId;
  const refill = {
    chainId: sourceChainId,
    chainName: "Base",
    status: tx.status,
    txHash: tx.gasTank?.sourceTxHash ?? (sameChain ? tx.gasTank?.destinationTxHash : undefined),
    bridge: sameChain ? undefined : {
      sourceChainId,
      destinationChainId: tx.chainId,
      destinationChainName: tx.chainName,
      destinationTxHash: tx.gasTank?.destinationTxHash,
    },
  };
  const explorer = useActivityExplorers(refill);
  if (!explorer.hasViewableTx && !explorer.hasBridgeDestLink) return null;
  return (
    <HStack justify="space-between">
      <Text color="fg.secondary">Transaction</Text>
      <ActivityExplorerActions tx={refill} explorer={explorer} showSourceChain />
    </HStack>
  );
}

function GasPumpIcon() {
  return (
    <Icon viewBox="0 0 24 24" boxSize="16px" fill="none" aria-hidden>
      <path
        d="M5.5 20V6.5A2.5 2.5 0 0 1 8 4h5a2.5 2.5 0 0 1 2.5 2.5V20M4 20h13M8 8h5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="m15.5 8.25 2.25 2.25v5.75a1.75 1.75 0 1 0 3.5 0V11.5l-1.5-1.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Icon>
  );
}

export default function TransactionMeta({
  tx,
  nativeSym,
  txFee,
  estimatedMaxCost,
  erc20Fee,
  displayTimestamp,
  formatWeiUsd,
}: {
  tx: CompletedTransaction;
  nativeSym: string;
  txFee: string | undefined;
  estimatedMaxCost: string | undefined;
  erc20Fee?: Erc20FeeDisplay;
  displayTimestamp: number;
  formatWeiUsd: (raw: string | undefined | null) => string | null;
}) {
  const unlock = useContext(UnlockRefillContext);
  const feeRaw = erc20Fee ? undefined : txFee ?? estimatedMaxCost;
  const feeLabel = feeRaw ? formatEthFee(feeRaw, nativeSym) : null;
  const fullFeeLabel = feeRaw ? formatEthExact(feeRaw, nativeSym) : null;
  const feeUsd =
    feeRaw && BigInt(feeRaw) === 0n ? "$0.00" : formatWeiUsd(feeRaw);
  const isEstimatedFee = !txFee && Boolean(estimatedMaxCost);
  const erc20AmountLabel = erc20Fee
    ? formatErc20FeeDisplayAmount(erc20Fee)
    : null;
  const erc20Primary = erc20Fee
    ? erc20Fee.usd ?? erc20AmountLabel ?? getErc20FeeStatusLabel(erc20Fee)
    : null;
  const erc20Secondary = erc20Fee
    ? erc20Fee.usd && erc20AmountLabel
      ? erc20AmountLabel
      : erc20Fee.symbol ?? `${erc20Fee.token.slice(0, 6)}…${erc20Fee.token.slice(-4)}`
    : null;

  return (
    <VStack spacing={3} align="stretch">
      <HStack spacing={2} justify="space-between" align="center" flexWrap="wrap">
        {erc20Fee && erc20Primary && erc20Secondary && (
          <Tooltip
            label={erc20AmountLabel ?? getErc20FeeStatusLabel(erc20Fee)}
            placement="top"
            openDelay={250}
            hasArrow
          >
            <HStack
              spacing={2}
              minH="40px"
              px={3.5}
              py={2}
              bg="surface.raised"
              borderRadius="full"
              color="fg.secondary"
              role="group"
              cursor="help"
              aria-label={`Gas fee ${erc20Primary}, ${erc20Secondary}`}
            >
              <TokenLogo
                symbol={erc20Fee.symbol}
                logoUrl={erc20Fee.logoUrl}
                alt={erc20Fee.symbol || "Fee token"}
                size="18px"
                fontSize="7px"
              />
              <VStack spacing={0} align="flex-start">
                <Text
                  color="fg.primary"
                  fontSize="xs"
                  fontWeight="700"
                  lineHeight="short"
                  sx={{ fontVariantNumeric: "tabular-nums" }}
                >
                  {erc20Primary}
                </Text>
                <Text
                  color="fg.secondary"
                  fontSize="2xs"
                  fontWeight="600"
                  lineHeight="short"
                  sx={{ fontVariantNumeric: "tabular-nums" }}
                >
                  {erc20Secondary}
                </Text>
              </VStack>
            </HStack>
          </Tooltip>
        )}
        {feeLabel && fullFeeLabel && (
          <Tooltip
            label={fullFeeLabel}
            placement="top"
            openDelay={250}
            hasArrow
          >
            <HStack
              spacing={2}
              minH="40px"
              px={3.5}
              py={2}
              bg="surface.raised"
              borderRadius="full"
              color="fg.secondary"
              role="group"
              cursor="help"
              aria-label={`${isEstimatedFee ? "Maximum gas fee" : "Gas fee"} ${
                feeUsd ?? feeLabel
              }, ${fullFeeLabel}`}
            >
              <GasPumpIcon />
              <VStack spacing={0} align="flex-start">
                <Text
                  color="fg.primary"
                  fontSize="xs"
                  fontWeight="700"
                  lineHeight="short"
                  sx={{ fontVariantNumeric: "tabular-nums" }}
                >
                  {feeUsd ?? feeLabel}
                </Text>
                {feeUsd && (
                  <Text
                    color="fg.secondary"
                    fontSize="2xs"
                    fontWeight="600"
                    lineHeight="short"
                    sx={{ fontVariantNumeric: "tabular-nums" }}
                  >
                    {feeLabel}
                  </Text>
                )}
              </VStack>
            </HStack>
          </Tooltip>
        )}

        <Box
          minW={0}
          maxW="100%"
          ml="auto"
          px={3.5}
          py={2}
          role="group"
          aria-label={`Signing account ${tx.tx.from}`}
        >
          <FromAccountDisplay chainId={tx.chainId} address={tx.tx.from} />
        </Box>
      </HStack>

      {tx.gasTank && (
        <Box bg="surface.raised" borderRadius="lg" fontSize="xs">
          <Box as="details" key={tx.id} sx={{
            "& summary::-webkit-details-marker": { display: "none" },
            "&[open] .refill-chevron": { transform: "rotate(90deg)" },
          }}>
            <HStack as="summary" px={2.5} py={2} minH="40px" spacing={1}
              cursor="pointer" listStyleType="none" borderRadius="lg" _hover={{ bg: "surface.raisedHover" }}>
              <ChevronRightIcon className="refill-chevron" boxSize={4} color="fg.secondary" aria-hidden />
              <Box color="accent.highlight" display="flex"><GasPumpIcon /></Box>
              <Text as="span" overflowWrap="anywhere" minW={0} fontWeight="600" letterSpacing="-0.15px">
                Refill ${tx.gasTank.refillUsd} {nativeSym} on {tx.chainName} from {tx.gasTank.tankName ?? "Gas Tank"}
              </Text>
              {tx.gasTank.stage !== "refilling" && tx.gasTank.stage !== "delayed" && tx.gasTank.stage !== "failed" && (
                <CheckIcon boxSize="10px" aria-label="Delivered" color="status.success.fg" />
              )}
            </HStack>
            <VStack align="stretch" mx={3} py={2} spacing={2} borderTopWidth="1px" borderColor="border.subtle">
              <RefillTransactions tx={tx} />
              {tx.gasTank.baseGasUsd && <HStack justify="space-between">
                <Text color="fg.secondary">Base gas</Text><Text fontWeight="600">${tx.gasTank.baseGasUsd}</Text>
              </HStack>}
              <HStack justify="space-between">
                <Text color="fg.secondary">{Number(tx.gasTank.relayFeeUsd) < 0 ? "Relay savings" : tx.gasTank.stage === "failed" ? "Quoted Relay fee" : "Relay fee"}</Text>
                <Text fontWeight="600">${String(tx.gasTank.relayFeeUsd).replace(/^-/, "")}</Text>
              </HStack>
            </VStack>
          </Box>
          {tx.gasTank.stage === "failed" && <Text pl="1.875rem" pr={3} pb={2} color="fg.secondary">{tx.gasTank.refundUsdc ? tx.gasTank.refundUsdc + " USDC returned to Gas Tank" : "Not delivered"}</Text>}
          {tx.gasTank.stage === "delayed" && (
            <Text px={3} pb={3} color="fg.secondary" fontSize="xs">
              {tx.gasTank.expired ? "Transaction expired. We’re still checking the refill." :
                <>Waiting for {nativeSym}. You can close WalletChan. We’ll send the transaction if the refill arrives before the request expires.</>}
            </Text>
          )}
          {tx.gasTank.stage === "locked" && (
            <VStack align="stretch" px={3} pb={3} spacing={2}>
              <Text color="fg.secondary" fontSize="xs">
                Gas refill successful. Unlock WalletChan to continue your transaction.
              </Text>
              {unlock && <Button alignSelf="flex-end" size="xs" variant="link" color="accent.highlight" onClick={unlock}>Unlock</Button>}
            </VStack>
          )}
          {tx.gasTank.stage === "paused" && <ExpiredRequest origin={tx.origin} bridge={!!tx.bridge} />}
        </Box>
      )}

      {tx.parentBundleId && tx.bundleIndex !== undefined && (
        <Text color="fg.secondary" fontSize="2xs" fontWeight="600">
          Sequential batch · call {tx.bundleIndex + 1}
        </Text>
      )}

      <Text
        color="fg.muted"
        fontSize="xs"
        fontWeight="500"
        textAlign="center"
        opacity={0.7}
        sx={{ fontVariantNumeric: "tabular-nums" }}
      >
        {formatLocalTimestamp(displayTimestamp)}
      </Text>
    </VStack>
  );
}
