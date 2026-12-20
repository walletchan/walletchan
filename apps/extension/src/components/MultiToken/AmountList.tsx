import { Box, Button, HStack, IconButton, Input, Text, VStack } from "@chakra-ui/react";
import { CloseIcon } from "@chakra-ui/icons";
import { formatUsd } from "@/lib/currencyFormatUtils";
import { formatTokenAmountFromBase } from "@/lib/tokenFormatUtils";
import { AmountSlider } from "./AmountSlider";
import { AssetRow } from "./AssetRow";
import { amountIssue, assetKey, impact, maxPortion, portion, sharesSymbol, type InputAsset, type Output } from "./model";
import type { usePrices } from "./usePrices";

export function AmountList({ items, network, setItems, edit, output, results, selling }: {
  items: InputAsset[];
  network: (id: number) => string;
  setItems: (items: InputAsset[]) => void;
  edit: () => void;
  output: Output | null;
  results: ReturnType<typeof usePrices>["results"];
  selling: boolean;
}) {
  const usd = items.reduce((sum, item) => sum + (Number(item.amount) || 0) * item.token.priceUsd, 0);
  return (
    <Box bg="surface.raised" border="1px solid" borderColor="border.subtle" rounded="lg" px={3} pb={1}>
      <HStack justify="space-between" py={1}>
        <Text color="fg.secondary" fontSize="sm" fontWeight="600">{selling ? "You pay" : "You send"} · {items.length}</Text>
        {usd > 0 && items.every(({ token }) => token.priceUsd > 0) && <Text fontSize="sm" isTruncated>{formatUsd(usd)}</Text>}
        <Button size="sm" variant="ghost" color="accent.secondary" onClick={edit}>Edit tokens</Button>
      </HStack>
      {items.map((item, index) => {
        const { token, amount } = item;
        const key = assetKey(token);
        const { error, price } = results[key] ?? {};
        const loss = output && price ? impact(item, price.buyAmount, output) : null;
        const issue = amountIssue(item) ?? error;
        const percent = maxPortion(token);
        const update = (value: string) => setItems(items.map((row, i) => i === index ? { token, amount: value } : row));
        return (
          <VStack key={key} align="stretch" spacing={1} borderTop="1px solid" borderColor="border.subtle" py={2}>
            <HStack spacing={1}>
              <AssetRow token={token} network={network(token.chainId)}
                showContract={items.some((other) => sharesSymbol(token, other.token))} />
              <Input aria-label={token.symbol + " amount on " + network(token.chainId)} inputMode="decimal"
                w="45%" minW={0} textAlign="right" px={2} value={amount} isInvalid={!!amountIssue(item)}
                fontSize="sm" sx={{ fontVariantNumeric: "tabular-nums" }} fontWeight="600" maxLength={90}
                onChange={(event) => {
                  const value = event.target.value.replace(",", ".");
                  if (/^\d*\.?\d*$/.test(value)) update(value);
                }} />
              <IconButton aria-label={"Remove " + token.symbol + " on " + network(token.chainId)}
                size="sm" variant="ghost" icon={<CloseIcon boxSize={2.5} />} onClick={() => setItems(items.filter((_, i) => i !== index))} />
            </HStack>
            <HStack justify="space-between" fontSize="xs" color="fg.secondary" spacing={1}>
              <Button variant="ghost" size="xs" minH="26px" minW={0} px={1} color="fg.secondary"
                onClick={() => update(portion(token, percent))}>
                <Text isTruncated>Bal. {token.balanceFormatted}</Text>
                <Text as="span" color="accent.secondary" ml={1}>{percent === 95 ? "Use 95%" : "Max"}</Text>
              </Button>
              {!issue && output && price ? (
                <Text isTruncated color={loss && loss > 3 ? "status.warning.emphasis" : "fg.secondary"}>
                  → {formatTokenAmountFromBase(price.buyAmount, output.info.decimals)} {output.info.symbol}
                  {loss && loss > 3 ? " (−" + loss.toFixed(1) + "%)" : ""}
                </Text>
              ) : !issue && token.priceUsd > 0 && <Text isTruncated>{formatUsd(Number(amount) * token.priceUsd)}</Text>}
            </HStack>
            <AmountSlider item={item} network={network(token.chainId)} update={update} />
            {issue && <Text role="alert" fontSize="xs" color="status.error.emphasis">{issue}</Text>}
          </VStack>
        );
      })}
    </Box>
  );
}
