import { ArrowDownIcon } from "@chakra-ui/icons";
import { Box, Center, HStack, Text } from "@chakra-ui/react";
import { formatUnits, getAddress } from "viem";
import { NATIVE_TOKEN_ADDRESS } from "@/chrome/swapApi";
import { CopyButton } from "@/components/CopyButton";
import { AddressContactAvatar } from "@/components/shared/AddressContactAvatar";
import { AddressActionsPopover } from "@/components/shared/LabeledAddressPopover";
import { ListSurface } from "@/components/ui";
import { useNetworks } from "@/contexts/NetworksContext";
import { useAddressContact } from "@/hooks/useAddressContacts";
import { getResolvedChainById } from "@/lib/chains";
import { formatUsd } from "@/lib/currencyFormatUtils";
import { AssetRow, type RowToken } from "./AssetRow";
import { assetKey, impact, sharesSymbol, totalOutput, units } from "./model";
import type { Review } from "./prepare";

// Group the whole part only. Review amounts must retain every base unit.
function exactAmount(value: string) {
  const [whole, fraction] = value.split(".");
  return BigInt(whole).toLocaleString("en-US") + (fraction ? "." + fraction : "");
}

function AmountRow({ token, network, amount, price, receiving }: {
  token: RowToken;
  network: string;
  amount: string;
  price: number;
  receiving?: boolean;
}) {
  return (
    <HStack px={3} py={2} spacing={3} sx={{ "@media (max-height: 600px)": { py: 1 } }}>
      <AssetRow token={token} network={network} wrap />
      <Box maxW="60%" textAlign="right" overflowWrap="anywhere" sx={{ fontVariantNumeric: "tabular-nums" }}>
        <Text fontSize="md" fontWeight="700" color={receiving ? "chart.positive" : "fg.primary"}>
          {receiving && "+"}{exactAmount(amount)}
        </Text>
        {price > 0 && <Text fontSize="xs" color="fg.secondary">{formatUsd(Number(amount) * price)}</Text>}
      </Box>
    </HStack>
  );
}

function Recipient({ address }: { address: string }) {
  const { contact } = useAddressContact(address);
  const checksum = getAddress(address);
  return (
    <HStack px={3} py={3} spacing={2.5} borderTopWidth="1px" borderColor="border.subtle">
      <AddressContactAvatar address={checksum} avatar={null} size={30} />
      <Box minW={0} flex={1}>
        <Text fontSize="xs" fontWeight="600" color="fg.secondary" overflowWrap="anywhere">
          Recipient{contact?.label && " · " + contact.label}
        </Text>
        <Text fontSize="sm" fontFamily="mono" overflowWrap="anywhere" lineHeight="shorter">
          {checksum.slice(0, 22)}<wbr />{checksum.slice(22)}
        </Text>
      </Box>
      <CopyButton value={checksum} label="Copy recipient address" />
    </HStack>
  );
}

export function ReviewOverview({ review, network }: {
  review: Review;
  network: (id: number) => string;
}) {
  const { networksInfo } = useNetworks();
  const { groups, output, recipient } = review;
  const legs = groups.flatMap(group => group.legs);
  const quotes = legs.flatMap(leg => leg.quote ?? []);
  const minimum = output && quotes.every(q => BigInt(q.minBuyAmount) > 0n)
    ? formatUnits(quotes.reduce((sum, q) => sum + BigInt(q.minBuyAmount), 0n), output.info.decimals)
    : null;
  const usd = legs.every(({ token }) => token.priceUsd > 0)
    ? legs.reduce((sum, { token, amount }) => sum + Number(amount) * token.priceUsd, 0) : null;
  return (
    <Box>
      <HStack mb={2} justify="space-between" fontSize="sm" fontWeight="600" color="fg.secondary">
        <Text as="h2">{output ? "You pay" : "You send"}</Text>
        {usd !== null && <Text>{formatUsd(usd)}</Text>}
      </HStack>
      <ListSurface as="div">
        {legs.map((leg) => {
          const { token, quote } = leg;
          const loss = output && quote ? impact(leg, quote.buyAmount, output) : null;
          const duplicate = token.contractAddress !== "native" && legs.some(other => sharesSymbol(token, other.token));
          return (
            <Box key={assetKey(token)} _notFirst={{ borderTopWidth: "1px", borderColor: "border.subtle" }}>
              <AmountRow token={token} network={network(token.chainId)} price={token.priceUsd}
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
        {output && <>
          <Box px={3} mt={2} borderTopWidth="1px" borderColor="border.subtle" position="relative">
            <Text pt={2} fontSize="xs" color="fg.secondary" fontWeight="600">You receive (est.)</Text>
            <Center position="absolute" top="0" left="50%" transform="translate(-50%, -50%)" boxSize="26px" rounded="full" bg="accent.highlight" color="accentFg.highlight">
              <ArrowDownIcon aria-hidden />
            </Center>
          </Box>
          <AmountRow token={{ symbol: output.info.symbol, chainId: output.chainId, logoUrl: output.logo,
            contractAddress: output.address.toLowerCase() === NATIVE_TOKEN_ADDRESS.toLowerCase() ? "native" : output.address }}
            network={network(output.chainId)} price={output.price} receiving
            amount={formatUnits(BigInt(totalOutput(quotes)), output.info.decimals)} />
          <HStack px={3} py={2.5} justify="space-between" borderTopWidth="1px" borderColor="border.subtle"
            fontSize="xs" color="fg.secondary" overflowWrap="anywhere">
            <Text>Minimum if all routes settle</Text>
            <Text textAlign="right" fontWeight="600">{minimum ? exactAmount(minimum) + " " + output.info.symbol : "Unavailable"}</Text>
          </HStack>
        </>}
        {recipient && <Recipient address={recipient} />}
      </ListSurface>
    </Box>
  );
}
