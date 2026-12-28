import { AddIcon, ArrowForwardIcon } from "@chakra-ui/icons";
import { Center, HStack, Icon, Text, VStack } from "@chakra-ui/react";

const roles = [
  ["Old wallet", "Signs", "status.error.emphasis"],
  ["Gas payer", "Pays the fee", "accent.secondary"],
  ["Fresh wallet", "Receives assets", "status.success.emphasis"],
] as const;

export function RescueDiagram() {
  return (
    <HStack spacing={0} textAlign="center">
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
  );
}
