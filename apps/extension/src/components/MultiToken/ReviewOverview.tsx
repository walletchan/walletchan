import { reviewedRate, summarizeRates } from "../Swap/quotedFee";
import { ReviewedWalletFee, ZeroSwapFee } from "../Swap/ReviewedWalletFee";
import { ArrowDownIcon } from "@chakra-ui/icons";
import { Box, Center, Flex, HStack, Text } from "@chakra-ui/react";
import { formatUnits, getAddress } from "viem";
import { NATIVE_TOKEN_ADDRESS } from "@/chrome/swapApi";
import { ReviewRecipient, ReviewMinimum } from "../Swap/ReviewDestination";
import { truncateAddress } from "@/lib/addressUtils";
import { formatWithCommas } from "@/lib/convertUtils";
import { AddressActionsPopover, LabeledAddressPopover } from "@/components/shared/LabeledAddressPopover";
import { ListSurface } from "@/components/ui";
import { useNetworks } from "@/contexts/NetworksContext";
import { getResolvedChainById } from "@/lib/chains";
import { formatTokenAmount, formatMinimumAmount } from "@/lib/tokenFormatUtils";
import { formatUsd } from "@/lib/currencyFormatUtils";
import { AssetRow, type RowToken } from "./AssetRow";
import { assetKey, impact, sharesSymbol, totalOutput, units } from "./model";
import type { Review } from "./prepare";

function AmountRow({ token, network, amount, price, receiving, feeOverride, exact }: {
  token: RowToken;
  network: string;
  amount: string;
  price: number;
  receiving?: boolean;
  exact?: boolean;
  feeOverride?: string;
}) {
  return (
    <HStack px={3} py={2} spacing={3} sx={{ "@media (max-height: 600px)": { py: 1 } }}>
      <AssetRow token={token} network={network} wrap />
      <Box maxW="60%" textAlign="right" overflowWrap="anywhere" sx={{ fontVariantNumeric: "tabular-nums" }}>
        {feeOverride === "0.00" ? <ZeroSwapFee /> : feeOverride && (
          <Text fontSize="2xs" color="fg.secondary">{feeOverride}% swap fee</Text>
        )}
        <Text title={amount + " " + token.symbol} fontSize="md" fontWeight="700" color={receiving ? "chart.positive" : "fg.primary"}>
          {receiving && "+"}{exact ? formatWithCommas(amount) : formatTokenAmount(amount, { thousandsSeparator: true })}
        </Text>
        {price > 0 && <Text fontSize="xs" color="fg.secondary">{formatUsd(Number(amount) * price)}</Text>}
      </Box>
    </HStack>
  );
}

export function ReviewOverview({ review, network, rescueRecipientChainId }: {
  rescueRecipientChainId?: number;
  review: Review;
  network: (id: number) => string;
}) {
  const { networksInfo } = useNetworks();
  const { groups, output, recipient } = review;
  const legs = groups.flatMap(group => group.legs);
  const distribution = review.payments && groups[0];
  const sendRecipient = recipient && !output && !distribution && rescueRecipientChainId == null
    ? getAddress(recipient) : null;
  const recipientPill = (address: string, chainId: number | null) => (
    <LabeledAddressPopover address={address} chainId={chainId} label={truncateAddress(address)}
      explorer={chainId == null ? undefined : getResolvedChainById(chainId, networksInfo)?.explorer}
      contextLabel="recipient address" showFallbackAvatar maxW="180px" />
  );
  const quotes = legs.flatMap(leg => leg.quote ?? []);
  const rates = legs.map(({ token, quote }) =>
    output && quote ? reviewedRate(quote, token.chainId !== output.chainId) : null);
  const sharedRate = summarizeRates(rates);
  const minimum = output && quotes.every(q => BigInt(q.minBuyAmount) > 0n)
    ? formatUnits(quotes.reduce((sum, q) => sum + BigInt(q.minBuyAmount), 0n), output.info.decimals)
    : null;
  const usd = legs.every(({ token }) => token.priceUsd > 0)
    ? legs.reduce((sum, { token, amount }) => sum + Number(amount) * token.priceUsd, 0) : null;
  return (
    <Box>
      <HStack mb={2} justify="space-between" fontSize="sm" fontWeight="600" color="fg.secondary">
        <Text as="h2">{output ? "You pay" : "You send"}</Text>
        {distribution ? (
          <Text fontSize="xs">
            {review.payments?.length} recipients
            {!distribution.batchTx && (distribution.transactions.length === 1 ? " · 1 transaction" : " · 2 transactions")}
          </Text>
        ) : usd !== null && <Text>{formatUsd(usd)}</Text>}
      </HStack>
      <ListSurface as="div">
        {legs.map((leg, index) => {
          const { token, quote } = leg;
          const loss = output && quote ? impact(leg, quote.buyAmount, output, quote) : null;
          const duplicate = token.contractAddress !== "native" && legs.some(other => sharesSymbol(token, other.token));
          return (
            <Box key={assetKey(token)} _notFirst={{ borderTopWidth: "1px", borderColor: "border.subtle" }}>
              <AmountRow token={token} exact={!!distribution} network={network(token.chainId)} price={token.priceUsd}
                feeOverride={sharedRate && rates[index] !== sharedRate ? rates[index] ?? undefined : undefined}
                amount={formatUnits(units(leg.amount, token.decimals), token.decimals)} />
              {duplicate && (
                <HStack px={3} pb={1} justify="space-between">
                  <Text fontFamily="mono" fontSize="xs" overflowWrap="anywhere">{token.contractAddress}</Text>
                  <AddressActionsPopover address={token.contractAddress} contextLabel="token contract"
                    explorer={getResolvedChainById(token.chainId, networksInfo)?.explorer} />
                </HStack>
              )}
              {loss !== null && loss > 3 && (
                <Text px={3} pb={2} fontSize="xs" color={loss > 10 ? "status.error.emphasis" : "status.warning.emphasis"}>
                  {loss.toFixed(1)}% price impact
                </Text>
              )}
            </Box>
          );
        })}
        {(output || distribution || sendRecipient) && (
          <Box px={3} mt={2} mb={distribution || sendRecipient ? 2 : undefined} borderTopWidth="1px" borderColor="border.subtle" position="relative">
            {output && <Text pt={2} fontSize="xs" color="fg.secondary" fontWeight="600">You receive (est.)</Text>}
            <Center position="absolute" top="0" left="50%" transform="translate(-50%, -50%)" boxSize="26px" rounded="full" bg="accent.highlight" color="accentFg.highlight">
              <ArrowDownIcon aria-hidden />
            </Center>
          </Box>
        )}
        {output && <>
          <AmountRow token={{ symbol: output.info.symbol, chainId: output.chainId, logoUrl: output.logo,
            contractAddress: output.address.toLowerCase() === NATIVE_TOKEN_ADDRESS.toLowerCase() ? "native" : output.address }}
            network={network(output.chainId)} price={output.price} receiving
            amount={formatUnits(BigInt(totalOutput(quotes)), output.info.decimals)} />
          <ReviewMinimum label="Minimum if all routes settle"
            exactAmount={minimum ? minimum + " " + output.info.symbol : undefined}
            amount={minimum ? formatMinimumAmount(minimum) + " " + output.info.symbol : "Unavailable"} />
          {sharedRate && <ReviewedWalletFee rate={sharedRate} fallback={quotes.some(q => q.feeTierFallback)} />}
        </>}
        {distribution && !distribution.batchTx && (
          <Text px={3} pb={2} fontSize="xs" color="fg.secondary">
            {distribution.transactions.length === 1 ? "Via Disperse"
              : "Approve the total, then distribute via Disperse. Approval remains if distribution fails."}
          </Text>
        )}
        {review.payments?.map(({ address, amount }, index, payments) => {
          const asset = legs[0].token;
          const value = Number(amount) * asset.priceUsd;
          return (
            <Flex key={address} align="center" justify="space-between" gap={1.5} px={3} py={2.5}
              sx={{ "@media (max-width: 349px)": { flexWrap: "wrap" } }}
              borderTopWidth={index ? "1px" : 0} borderColor="border.subtle">
              <HStack minW={0} spacing={1.5}>
                <Text flexShrink={0} minW={payments.length >= 10 ? "2.5ch" : "1.5ch"} textAlign="right"
                  fontSize="xs" fontWeight="600" color="fg.secondary" sx={{ fontVariantNumeric: "tabular-nums" }}
                  aria-label={"Recipient " + (index + 1)}>{index + 1}.</Text>
                {recipientPill(address, asset.chainId)}
              </HStack>
              <Box ml="auto" flexShrink={0} maxW="calc(100% - 160px)" textAlign="right" overflowWrap="anywhere"
                sx={{ fontVariantNumeric: "tabular-nums", "@media (max-width: 370px)": { fontSize: "13px" },
                  "@media (max-width: 349px)": { maxW: "100%" } }} fontSize="sm">
                <Text fontWeight="600">{formatWithCommas(amount)} {asset.symbol}</Text>
                {value > 0 && Number.isFinite(value) && <Text fontSize="xs" color="fg.secondary">{formatUsd(value)}</Text>}
              </Box>
            </Flex>
          );
        })}
        {sendRecipient ? (
          <HStack px={3} py={2.5} justify="space-between">
            <Text fontSize="xs" fontWeight="600" color="fg.secondary">Recipient</Text>
            {recipientPill(sendRecipient, groups.length === 1 ? groups[0].chainId : null)}
          </HStack>
        ) : recipient && <ReviewRecipient address={recipient} chainId={rescueRecipientChainId} />}
      </ListSurface>
    </Box>
  );
}
