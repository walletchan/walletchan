import { Box, HStack, Text } from "@chakra-ui/react";
import { keyframes } from "@emotion/react";
import { AnimatedPortfolioValue } from "../AnimatedPortfolioValue";

const balanceSweep = keyframes`
  from { transform: translateX(-75%); }
  to { transform: translateX(75%); }
`;

interface Props {
  checked: number;
  total: number;
  subtotal: number;
  hideValue: boolean;
}

export function BundleRefreshProgress({ checked, total, subtotal, hideValue }: Props) {
  return (
    <Box>
      <HStack justify="space-between" flexWrap="wrap" rowGap={1} mb={2} sx={{ fontVariantNumeric: "tabular-nums" }}>
        <Text>
          Refreshing balances:{" "}
          <Text as="span" color="fg.primary" fontWeight="600">
            <AnimatedPortfolioValue value={subtotal} hideValue={hideValue} />
          </Text>
        </Text>
        <Text>{checked} of {total} accounts</Text>
      </HStack>
      <Box
        role="progressbar"
        aria-label="Bundle balances checked"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={checked}
        display="flex"
        h="5px"
        rounded="full"
        bg="border.default"
        overflow="hidden"
      >
        <Box
          h="full"
          bg="accent.highlight"
          rounded="full"
          w={`${(checked / total) * 100}%`}
          transition="width 200ms ease-out"
        />
        <Box
          flex="1"
          overflow="hidden"
          sx={{
            "@media (prefers-reduced-motion: no-preference)": {
              "&::after": {
                content: '""',
                display: "block",
                height: "100%",
                background: "linear-gradient(90deg, transparent 25%, currentColor 50%, transparent 75%)",
                opacity: 0.4,
                animation: `${balanceSweep} 1.6s linear infinite`,
              },
            },
          }}
        />
      </Box>
    </Box>
  );
}
