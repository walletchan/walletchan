import { Box, Text, VStack } from "@chakra-ui/react";
import GridPlusSetupScreen from "@/components/GridPlus/GridPlusSetupScreen";
import type { HardwareWalletAccountSelection } from "@/components/HardwareWallet/types";
import { OnboardingCanvas, OnboardingFooter, OnboardingHeader } from "./OnboardingShell";

export function GridPlusOnboardingStep({ onBack, onProgressStepClick, onCollect }: {
  onBack(): void;
  onProgressStepClick(step: number): void;
  onCollect(selection: HardwareWalletAccountSelection): Promise<void>;
}) {
  return <GridPlusSetupScreen onboarding onBack={onBack} onComplete={async () => undefined} onCollect={onCollect}
    renderLayout={({ content, primaryAction }) => <OnboardingCanvas currentStep={1} onStepClick={onProgressStepClick}
      header={<OnboardingHeader onBack={onBack} step={1} />}
      footer={<OnboardingFooter><Box sx={{ "& > button": { width: "100%" } }}>{primaryAction}</Box></OnboardingFooter>}>
      <VStack align="stretch" spacing={6}>
        <Text as="h1" fontSize="2xl" fontWeight="700" letterSpacing="-0.02em">Connect your GridPlus</Text>
        {content}
      </VStack>
    </OnboardingCanvas>} />;
}
