import { Box, Text, VStack } from "@chakra-ui/react";
import { lazy, Suspense } from "react";
import GridPlusSetupScreen from "@/components/GridPlus/GridPlusSetupScreen";
import type { HardwareWalletAccountSelection } from "@/components/HardwareWallet/types";
import { OnboardingCanvas, OnboardingFooter, OnboardingHeader } from "./OnboardingShell";

const ShellSetup = lazy(() => import("@/components/KeycardShell/Setup"));

type StepProps = {
  shell: true;
  onCollect(selection: import("@/components/KeycardShell/Setup").ShellSelection): Promise<void>;
} | {
  shell?: false;
  onCollect(selection: HardwareWalletAccountSelection): Promise<void>;
};

export function HardwareSetupStep(props: StepProps & {
  onBack(): void;
  onProgressStepClick(step: number): void;
}) {
  const { shell, onBack, onProgressStepClick } = props;
  const common = { onBack, onComplete: async () => undefined,
    renderLayout: ({ content, primaryAction }: import("@/components/HardwareWallet/AddHardwareWalletFlow").HardwareWalletFlowLayoutParts) => <OnboardingCanvas currentStep={1} onStepClick={onProgressStepClick}
      header={<OnboardingHeader onBack={onBack} step={1} />}
      footer={<OnboardingFooter><Box sx={{ "& > button": { width: "100%" } }}>{primaryAction}</Box></OnboardingFooter>}>
      <VStack align="stretch" spacing={6}>
        <Text as="h1" fontSize="2xl" fontWeight="700" letterSpacing="-0.02em">Connect your {shell ? "Keycard Shell" : "GridPlus"}</Text>
        {content}
      </VStack>
    </OnboardingCanvas> };
  return props.shell
    ? <Suspense fallback={null}><ShellSetup {...common} onCollect={props.onCollect} /></Suspense>
    : <GridPlusSetupScreen onboarding {...common} onCollect={props.onCollect} />;
}
