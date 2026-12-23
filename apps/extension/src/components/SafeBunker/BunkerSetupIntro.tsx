import { ArrowForwardIcon, LockIcon, RepeatIcon, WarningTwoIcon } from "@chakra-ui/icons";
import { Box, Button, HStack, Text, VStack } from "@chakra-ui/react";
import { AppHeader, AppScreen, ScreenBody, StickyActionBar } from "@/components/ui";
import { GlobeIcon } from "@/components/Settings/icons";
import { KeyIcon, SafeIcon, SeedIcon } from "@/components/shared/AccountTypeIcons";

export function BunkerSetupIntro({ onBack, onProceed }: { onBack: () => void; onProceed: () => void }) {
  return <AppScreen>
    <AppHeader title="Safe Bunker" onBack={onBack} />
    <ScreenBody pt={3}>
      <VStack align="stretch" spacing={4}>
        <VStack spacing={2}>
          <Box p={3} borderRadius="lg" bg="surface.raised" color="accent.highlight"><SafeIcon boxSize={10} /></Box>
          <Text fontSize="lg" fontWeight="700" textAlign="center" sx={{ textWrap: "balance" }}>One address. New signer on every transaction.</Text>
          <Text fontSize="sm" color="fg.secondary" textAlign="center">Each owner signs once.</Text>
        </VStack>
        <Box p={4} bg="surface.raised" border="1px solid" borderColor="border.subtle" borderRadius="lg" role="img" aria-label="Each transaction replaces the current signing owner with the next owner from your recovery phrase">
          <HStack justify="space-between" spacing={2}>
            <VStack spacing={2} flex={1}><LockIcon boxSize={5} color="fg.secondary" /><Text fontSize="xs" fontWeight="600">Owner #1</Text></VStack>
            <VStack spacing={1}><ArrowForwardIcon boxSize={5} color="accent.highlight" /><Text fontSize="2xs" color="fg.secondary">Transaction</Text></VStack>
            <VStack spacing={2} flex={1}><RepeatIcon boxSize={5} color="accent.highlight" /><Text fontSize="xs" fontWeight="600">Owner #2</Text></VStack>
          </HStack>
        </Box>
        <VStack align="stretch" spacing={2}>
          {[
            { Icon: KeyIcon, label: "One recovery phrase" },
            { Icon: SeedIcon, label: "Gas paid by another account" },
            { Icon: GlobeIcon, label: "Separate Safe Bunker per Network" },
          ].map(({ Icon, label }) => (
            <HStack key={label} spacing={3} color="fg.secondary">
              <Box display="flex" p={2} bg="surface.raised" borderRadius="md"><Icon boxSize={4} aria-hidden="true" /></Box>
              <Text fontSize="sm" fontWeight="500">{label}</Text>
            </HStack>
          ))}
        </VStack>
        <HStack spacing={2}>
          <WarningTwoIcon boxSize={3.5} color="status.warning.fg" aria-hidden="true" />
          <Text fontSize="xs" color="fg.secondary">Safe Bunker can’t sign messages or typed data.</Text>
        </HStack>
      </VStack>
    </ScreenBody>
    <StickyActionBar primaryAction={<Button variant="brand" onClick={onProceed}>Proceed</Button>} />
  </AppScreen>;
}
