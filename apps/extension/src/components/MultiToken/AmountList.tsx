import { Box, Button, Grid, HStack, Input, Text } from "@chakra-ui/react";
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
    <Grid templateColumns="fit-content(min(42%, 144px)) minmax(0, 1fr)" columnGap={2}
      bg="surface.raised" border="1px solid" borderColor="border.default" rounded="lg" px={3} pb={selling ? 2 : 1}>
      <HStack gridColumn="1 / -1" justify="space-between" py={0.5}>
        <Text as="h2" minW={0} fontSize="sm" fontWeight="600" color="fg.secondary">
          {selling ? "You pay" : "You send"}
          {usd > 0 && items.every(({ token }) => token.priceUsd > 0) && (
            <Text as="span" color="fg.primary" sx={{ fontVariantNumeric: "tabular-nums" }} overflowWrap="anywhere">
              {" "}{formatUsd(usd)}
            </Text>
          )}
        </Text>
        <Button size="sm" variant="ghost" fontSize="xs" px={2} mr={-2} color="accent.secondary" onClick={edit}>Edit tokens</Button>
      </HStack>
      {items.map((item, index) => {
        const { token, amount } = item;
        const key = assetKey(token);
        const { error, price } = results[key] ?? {};
        const loss = output && price ? impact(item, price.buyAmount, output) : null;
        const issue = (amount.split(".")[1]?.length ?? 0) > token.decimals
          ? token.symbol + " supports " + token.decimals + " decimal places"
          : amountIssue(item) ?? error;
        const percent = maxPortion(token);
        const update = (value: string) => setItems(items.map((row, i) => i === index ? { token, amount: value } : row));
        return (
          <Grid key={key} gridColumn="1 / -1" templateColumns="subgrid" alignItems="center" rowGap={1}
            borderTop="1px solid" borderColor="border.subtle" py={2}>
            <AssetRow token={token} network={network(token.chainId)}
              onRemove={() => setItems(items.filter((_, i) => i !== index))}
              showContract={items.some((other) => sharesSymbol(token, other.token))} />
            <Box minW={0} sx={{ containerType: "inline-size" }}>
              {/* The mono digits are 0.6em wide. Fit the exact amount down to 12px, then allow native scrolling. */}
              <Input aria-label={token.symbol + " amount on " + network(token.chainId)} inputMode="decimal"
                w="full" minW={0} textAlign="right" px="min(3cqi, 8px)" value={amount} isInvalid={!!amountIssue(item)}
                fontSize={`clamp(12px, (100cqi - 20px) / ${Math.max(1, amount.length) * 0.6}, 16px)`}
                fontFamily="mono" bg="surface.sunken" placeholder="0.0" maxLength={90}
                sx={{ "&:focus:not([aria-invalid=true])": { borderColor: "fg.muted", boxShadow: "none" } }}
                onChange={(event) => {
                  const value = event.target.value.replace(",", ".");
                  if (/^\d*\.?\d*$/.test(value)) update(value);
                }} />
            </Box>
            <HStack gridColumn="1 / -1" justify="space-between" fontSize="xs" color="fg.secondary" spacing={1}>
              <Button variant="ghost" size="xs" minH="24px" minW={0} px={0} color="fg.secondary" title={"Balance " + token.balanceFormatted + " " + token.symbol}
                onClick={() => update(portion(token, percent))}>
                <Text isTruncated fontWeight="500">Balance {token.balanceFormatted}</Text>
                <Text as="span" color="accent.secondary" ml={1.5}>{percent === 95 ? "95%" : "MAX"}</Text>
              </Button>
              {!issue && output && price ? (
                <Text isTruncated title={formatTokenAmountFromBase(price.buyAmount, output.info.decimals) + " " + output.info.symbol} color={loss && loss > 3 ? "status.warning.emphasis" : "fg.secondary"}>
                  → {formatTokenAmountFromBase(price.buyAmount, output.info.decimals)} {output.info.symbol}
                  {loss && loss > 3 ? " (−" + loss.toFixed(1) + "%)" : ""}
                </Text>
              ) : !issue && token.priceUsd > 0 && <Text isTruncated>{formatUsd(Number(amount) * token.priceUsd)}</Text>}
            </HStack>
            <AmountSlider item={item} network={network(token.chainId)} update={update} />
            {issue && <Text gridColumn="1 / -1" role="alert" fontSize="xs" color="status.error.emphasis">{issue}</Text>}
          </Grid>
        );
      })}
    </Grid>
  );
}
