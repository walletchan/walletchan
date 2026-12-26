import { Box, HStack, Text, VStack } from "@chakra-ui/react";
import { LabeledAddressPopover } from "@/components/shared/LabeledAddressPopover";
import { truncateAddress } from "@/lib/addressUtils";
import type { ReactNode } from "react";
import type { AssetTransferRecord } from "@/chrome/txHistoryStorage";
import TokenLogo from "@/components/TokenLogo";
import { TokenContractPopover } from "@/components/shared/TokenContractPopover";
import { appendTokenSymbol } from "@/lib/tokenAmountFormat";

export type FormatUsd = (
  amountWei: string,
  decimals: number,
  chainId: number,
  addressOrNative: string,
) => string | null;

export function TransferBreakdown({ children }: { children: ReactNode }) {
  return (
    <VStack spacing={2} align="stretch" mt={1.5} ml={1} pl={2}
      borderLeft="1px solid" borderColor="border.subtle">
      {children}
    </VStack>
  );
}

export function TransferCounterparty({ address, direction, chainId, explorer }: {
  address: string;
  direction: "in" | "out";
  chainId: number;
  explorer?: string;
}) {
  const outgoing = direction === "out";
  return (
    <HStack spacing={1.5} minW={0}>
      <Text fontSize="2xs" color="fg.secondary" flexShrink={0}>{outgoing ? "to" : "from"}</Text>
      <LabeledAddressPopover address={address} chainId={chainId} explorer={explorer}
        label={truncateAddress(address)} contextLabel={outgoing ? "recipient address" : "sender address"}
        showFallbackAvatar maxW="180px" />
    </HStack>
  );
}

export function Erc20TokenIdentity({
  token,
  logoUrl,
  symbol,
  explorer,
  meta,
}: {
  token: string;
  logoUrl?: string;
  symbol?: string;
  explorer?: string;
  meta?: ReactNode;
}) {
  const displaySymbol = symbol || `${token.slice(0, 6)}…${token.slice(-4)}`;
  const logo = (
    <TokenLogo
      logoUrl={logoUrl}
      symbol={symbol}
      alt={displaySymbol}
      size="28px"
      fontSize="8px"
    />
  );
  const symbolText = (
    <Text
      fontSize="sm"
      fontWeight="700"
      lineHeight="1.2"
      color="inherit"
      noOfLines={1}
      maxW="120px"
    >
      {displaySymbol}
    </Text>
  );
  const symbolWithContract = /^0x[a-fA-F0-9]{40}$/.test(token) ? (
    <TokenContractPopover
      address={token}
      explorer={explorer}
      symbol={symbol || "token"}
      triggerColor="fg.primary"
    >
      {symbolText}
    </TokenContractPopover>
  ) : (
    symbolText
  );

  return (
    <HStack spacing={2.5} minW={0} color="fg.primary" align="center">
      {logo}
      <VStack spacing={0} minW={0} align="stretch">
        {symbolWithContract}
        {meta}
      </VStack>
    </HStack>
  );
}

export default function Erc20TransferRow({
  transfer,
  formatted,
  direction,
  chainId,
  explorer,
  formatUsd,
}: {
  transfer: AssetTransferRecord;
  formatted: string;
  direction: "in" | "out";
  chainId: number;
  explorer?: string;
  formatUsd: FormatUsd;
}) {
  const isNegative = direction === "out";
  const usd = formatUsd(
    transfer.amountWei,
    transfer.decimals ?? 18,
    chainId,
    transfer.token,
  );

  return (
    <Box py={2} minW={0} w="full">
      <HStack justify="space-between" spacing={2} minW={0}>
        <Erc20TokenIdentity token={transfer.token} logoUrl={transfer.logoUrl}
          symbol={transfer.symbol} explorer={explorer} />
        <VStack spacing={0} align="flex-end" minW={0} maxW="64%" flexShrink={0}>
          <Text
            fontSize="sm"
            fontWeight="700"
            color={isNegative ? "chart.negative" : "chart.positive"}
            fontFamily="mono"
            textAlign="right"
            overflowWrap="anywhere"
          >
            {appendTokenSymbol(formatted, transfer.symbol ?? "")}
          </Text>
          {usd && (
            <Text fontSize="2xs" color="text.tertiary" fontWeight="600">
              {usd}
            </Text>
          )}
        </VStack>
      </HStack>
      <TransferBreakdown>
        <TransferCounterparty address={transfer.counterparty} direction={direction}
          chainId={chainId} explorer={explorer} />
      </TransferBreakdown>
    </Box>
  );
}
