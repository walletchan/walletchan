import { InfoOutlineIcon, WarningTwoIcon } from "@chakra-ui/icons";
import { Box, HStack, Text } from "@chakra-ui/react";

interface SimulationBannerProps {
  borders: { medium: string };
}

function SimulationBanner({
  borders,
  tone,
  children,
}: SimulationBannerProps & { tone: "error" | "info"; children: string }) {
  const Icon = tone === "error" ? WarningTwoIcon : InfoOutlineIcon;
  const color = `status.${tone}.fg`;
  return (
    <Box
      border={borders.medium}
      borderColor={`status.${tone}.border`}
      borderRadius="lg"
      bg={`status.${tone}.bg`}
      boxShadow="card"
      px={3}
      py={2.5}
    >
      <HStack spacing={2} align="flex-start">
        <Icon boxSize="14px" color={color} mt="2px" flexShrink={0} />
        <Text fontSize="xs" fontWeight="700" color={color} lineHeight="short">
          {children}
        </Text>
      </HStack>
    </Box>
  );
}

export function SimulationRevertedBanner(props: SimulationBannerProps) {
  return (
    <SimulationBanner {...props} tone="error">
      Simulated transaction reverted. Signing this is likely to fail onchain.
    </SimulationBanner>
  );
}

export function SimulationUnavailableBanner(props: SimulationBannerProps) {
  return (
    <SimulationBanner {...props} tone="info">
      Asset change simulation unavailable. Onchain transfers may still occur.
    </SimulationBanner>
  );
}
