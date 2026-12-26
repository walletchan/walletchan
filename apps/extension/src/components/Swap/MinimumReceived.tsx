import { Box, Collapse, Icon, Text, VStack } from "@chakra-ui/react";
import { formatQuoteSummaryAmount } from "./swapViewUtils";

function ChevronIcon({
  isOpen,
  ...props
}: { isOpen: boolean } & React.ComponentProps<typeof Icon>) {
  return (
    <Icon
      viewBox="0 0 24 24"
      transform={isOpen ? "rotate(180deg)" : undefined}
      transition="transform 0.2s"
      {...props}
    >
      <path
        fill="currentColor"
        d="M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6z"
      />
    </Icon>
  );
}

export function MinimumReceived({
  minBuyAmount, buyTokenSymbol, minBuyUsd, isOpen, onToggle, children,
}: {
  minBuyAmount: string;
  buyTokenSymbol: string;
  minBuyUsd: string | null;
  isOpen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  const displayMinBuyAmount = formatQuoteSummaryAmount(minBuyAmount);
  return (
    <Box
      bg="surface.sunken"
      border="1px solid"
      borderColor="border.default"
      borderRadius="lg"
      px={3}
      py={2}
    >
      <Box
        as="button"
        display="grid"
        gridTemplateColumns="max-content minmax(0, 1fr) 16px"
        columnGap={2}
        alignItems="center"
        w="full"
        textAlign="left"
        onClick={onToggle}
        cursor="pointer"
        aria-expanded={isOpen}
      >
        <Text
          fontSize="xs"
          fontWeight="600"
          color="fg.secondary"
          whiteSpace="nowrap"
        >
          Minimum received
        </Text>
        <VStack spacing={0} align="flex-end" minW={0}>
          <Text
            fontSize="sm"
            fontWeight="700"
            whiteSpace="nowrap"
            sx={{ fontVariantNumeric: "tabular-nums" }}
            title={`${minBuyAmount} ${buyTokenSymbol}`}
          >
            {displayMinBuyAmount} {buyTokenSymbol}
          </Text>
          {minBuyUsd && (
            <Text fontSize="xs" color="text.tertiary" fontWeight="600">
              {minBuyUsd}
            </Text>
          )}
        </VStack>
        <ChevronIcon isOpen={isOpen} boxSize={4} color="text.tertiary" />
      </Box>

      <Collapse in={isOpen} animateOpacity>
        <VStack
          spacing={2}
          align="stretch"
          mt={2}
          pt={2}
          borderTop="1px solid"
          borderColor="border.subtle"
        >
          {children}
        </VStack>
      </Collapse>
    </Box>
  );
}
