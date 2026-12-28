import { WarningTwoIcon } from "@chakra-ui/icons";
import { Box, HStack, Image, Spacer, Text, VStack } from "@chakra-ui/react";
import UnlockMascot from "../UnlockMascot";
import { RescueDiagram } from "./RescueDiagram";

export function Overview() {
  return (
    <VStack flex="1 0 auto" spacing={0} textAlign="center">
      <VStack spacing={2}>
        <Box
          position="relative"
          boxSize="clamp(80px, 16vh, 128px)"
          transform="translateX(-8%)"
          sx={{ "@media (max-height: 530px)": { display: "none" } }}
          aria-hidden
        >
          <UnlockMascot state="attentive" />
          <Image
            src="/mascot/rescue-lifebuoy.svg"
            alt=""
            draggable={false}
            position="absolute"
            bottom={0}
            left="79%"
            w="50%"
          />
        </Box>
        <Text as="h1" fontWeight="700" fontSize="2xl" lineHeight="1.2">
          Rescue funds
        </Text>
        <Text color="fg.secondary" fontSize="clamp(0.75rem, 3.9vw, 1rem)">
          Private key compromised? Rescue your assets.
        </Text>
      </VStack>
      <Spacer />
      <Box w="full" py={4}>
        <RescueDiagram />
      </Box>
      <Spacer flex={2} />
    </VStack>
  );
}

export function RecoveryWarning() {
  return (
    <HStack align="center" spacing={3} maxW="380px" mx="auto">
      <WarningTwoIcon color="status.warning.emphasis" boxSize={5} />
      <Text fontSize="sm" color="fg.secondary">
        Recovery isn’t guaranteed. Anyone with the key can still take funds. Retire every wallet on a leaked seed.
      </Text>
    </HStack>
  );
}
