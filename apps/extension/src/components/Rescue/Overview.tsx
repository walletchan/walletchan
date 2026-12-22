import { AddIcon, ArrowForwardIcon, WarningTwoIcon } from "@chakra-ui/icons";
import { Box, Center, HStack, Icon, Image, Spacer, Text, VStack } from "@chakra-ui/react";
import UnlockMascot from "../UnlockMascot";

const roles = [
  ["Old wallet", "Signs", "status.error.emphasis"],
  ["Gas payer", "Pays the fee", "accent.secondary"],
  ["Fresh wallet", "Receives assets", "status.success.emphasis"],
] as const;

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
      <HStack w="full" py={4} spacing={0}>
        {roles.map(([role, detail, color], i) => (
          <VStack key={role} position="relative" flex={1} spacing={1}>
            {i > 0 && (
              <Center position="absolute" top="12px" left="-10px" boxSize={5} color="fg.secondary">
                {i === 1 ? <AddIcon boxSize={3} /> : <ArrowForwardIcon boxSize={5} />}
              </Center>
            )}
            <Center boxSize="44px" rounded="full" bg="surface.raised" color={color} mb={1}>
              <Icon
                boxSize={6}
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
                aria-hidden
              >
                {i === 1 ? (
                  <path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M2 21h14M4 10h10m0 3h1a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0V8l-4-4m4 6h-2a2 2 0 0 1-2-2V5" />
                ) : (
                  <>
                    <path d="M19 8V4L5 6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2H3" />
                    <path d={i === 0 ? "M12 11v3m0 3h.01" : "m9 14 2 2 4-4"} />
                  </>
                )}
              </Icon>
            </Center>
            <Text fontWeight="600" fontSize="sm">
              {role}
            </Text>
            <Text fontSize="xs" color="fg.secondary">
              {detail}
            </Text>
          </VStack>
        ))}
      </HStack>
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
