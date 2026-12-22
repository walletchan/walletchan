import { WarningTwoIcon } from "@chakra-ui/icons";
import { Box, HStack, Text } from "@chakra-ui/react";
import type { RescueRelay } from "@/chrome/rescue/capabilities";
import { ListSurface } from "@/components/ui";
import { NetworkFee, type GasChange } from "./NetworkFee";
import { PayerPicker, type PayerPickerProps } from "./PayerPicker";
import type { Inventories } from "./inventoryScan";
import type { NetworkQuote } from "./useGuidedQuotes";

export function RouteWarning({ relay, compact }: { relay: RescueRelay; compact?: boolean }) {
  if (relay !== "48club" && relay !== "public") return null;
  if (compact) return (
    <Text role="note" color="status.warning.emphasis" fontSize="xs" px={2}>
      {relay === "public" ? "Bots may move funds first on public RPCs." : "48 Club may share logs and state changes with searchers."}
    </Text>
  );
  const warning = relay === "public"
    ? "Bots can see this transaction and may move funds first."
    : "48 Club sees the signed bundle and may share logs and state changes with searchers.";
  return (
    <HStack
      role="note" px={3} py={2.5} spacing={2} color="status.warning.emphasis"
      bg="status.warning.tint" borderTopWidth="1px" borderColor="border.subtle"
    >
      <WarningTwoIcon boxSize={3.5} />
      <Text fontSize="xs">{warning}</Text>
    </HStack>
  );
}

export function GuidedFeeSummary({ rows, inventories, networks, onGasChange, ...picker }: {
  rows: NetworkQuote[];
  onGasChange: GasChange;
  inventories?: Inventories;
  networks: number[];
} & Omit<PayerPickerProps, "compact" | "chainId">) {
  return (
    <Box aria-label="Rescue fees" role="group">
      <Box mb={1}>
        <PayerPicker {...picker} compact chainId={rows[0]?.chainId ?? 1} />
      </Box>
      <ListSurface as="div">
        <Box maxH="34vh" overflowY="auto">
          {rows.map((row) => (
            <NetworkFee
              key={row.chainId} row={row} networks={networks} onGasChange={onGasChange}
              disabled={picker.disabled}
              price={inventories?.[row.chainId]?.rows.find((asset) => asset.kind === "native")?.info?.priceUsd}
            />
          ))}
        </Box>
      </ListSurface>
    </Box>
  );
}
