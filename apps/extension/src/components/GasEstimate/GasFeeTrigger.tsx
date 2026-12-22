import { ChevronDownIcon } from "@chakra-ui/icons";
import { Button, Flex, HStack, Text } from "@chakra-ui/react";
import { forwardRef } from "react";
import { useTheme } from "@/theme";
import { TIER_LABELS, type GasTierSelection } from "@/lib/gasTiers";
import { GAS_TIER_ACCENT } from "./model/tierPresentation";

interface GasFeeTriggerProps {
  expanded: boolean;
  inlineNetwork?: string;
  fiatFee: string | null;
  nativeFee: string;
  tier?: GasTierSelection;
  onToggle: () => void;
  isDisabled?: boolean;
}

/** Compact trigger for the anchored fee-detail popover. */
export const GasFeeTrigger = forwardRef<HTMLButtonElement, GasFeeTriggerProps>(
  function GasFeeTrigger(
    { expanded, inlineNetwork, fiatFee, nativeFee, tier, onToggle, isDisabled = false, ...triggerProps },
    ref,
  ) {
    const { tokens } = useTheme();

    return (
      <Button
        {...triggerProps}
        ref={ref}
        type="button"
        variant="unstyled"
        display="flex"
        w={inlineNetwork ? "auto" : "full"}
        flex={inlineNetwork ? 1 : undefined}
        minW={inlineNetwork ? "102px" : undefined}
        aria-label={inlineNetwork ? "Gas fee on " + inlineNetwork : undefined}
        minH="44px"
        h="auto"
        px={inlineNetwork ? 0 : 3}
        py={1}
        onClick={onToggle}
        onKeyDown={(event) => {
          // Escape can arrive before the popover has taken focus.
          if (expanded && event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            onToggle();
          }
        }}
        isDisabled={isDisabled}
        aria-expanded={expanded}
        border={inlineNetwork ? "none" : tokens.borders.thin}
        borderColor="border.default"
        borderRadius="lg"
        bg="surface.raised"
        fontWeight="inherit"
        textTransform="none"
        _hover={{ bg: "surface.raisedHover" }}
        _focus={{ outline: "none" }}
        _focusVisible={{ boxShadow: "focus" }}
        justifyContent="space-between"
        gap={3}
      >
        {!inlineNetwork && (
          <Text fontSize="xs" color="text.secondary" fontWeight="600" flexShrink={0}>
            Gas fee
          </Text>
        )}
        <HStack spacing={1.5} minW={0} flex="1" justify="flex-end">
          <GasFeeAmounts fiatFee={fiatFee} nativeFee={nativeFee} stackOnNarrow={!!inlineNetwork} />
          {tier && (
            <Text
              px={2}
              py={0.5}
              borderRadius="md"
              bg="surface.sunken"
              color={GAS_TIER_ACCENT[tier]}
              sx={inlineNetwork ? { "@media (max-width: 449px)": { display: "none" } } : undefined}
              fontSize="xs"
              fontWeight="700"
              flexShrink={0}
            >
              {TIER_LABELS[tier]}
            </Text>
          )}
          <ChevronDownIcon
            boxSize={4}
            flexShrink={0}
            color="text.tertiary"
            transform={expanded ? "rotate(180deg)" : "rotate(0deg)"}
            transitionProperty="transform"
            transitionDuration="fast"
            aria-hidden
          />
        </HStack>
      </Button>
    );
  },
);

function GasFeeAmounts({ fiatFee, nativeFee, stackOnNarrow }: Pick<GasFeeTriggerProps, "fiatFee" | "nativeFee"> & {
  stackOnNarrow?: boolean;
}) {
  return (
    <Flex
      minW={0} wrap="wrap" justify="flex-end" align="center" columnGap={1.5}
      sx={stackOnNarrow ? { "@media (max-width: 499px)": { flexFlow: "column nowrap", alignItems: "flex-end" } } : undefined}
    >
      <Text
        fontSize="xs"
        fontWeight="700"
        color="text.primary"
        sx={{ fontVariantNumeric: "tabular-nums" }}
        maxW="full" noOfLines={1}
      >
        {fiatFee || nativeFee}
      </Text>
      {fiatFee && (
        <Text
          fontSize="2xs"
          color="text.tertiary"
          fontWeight="600"
          fontFamily="mono"
          maxW="full" noOfLines={1}
        >
          {nativeFee}
        </Text>
      )}
    </Flex>
  );
}
