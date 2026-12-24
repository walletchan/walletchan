import { useEffect, useState } from "react";
import { HStack, Spinner, Text, VStack } from "@chakra-ui/react";
import WalletConnectLogoIcon from "@/components/WalletConnectLogoIcon";
import { WalletConnectSetup, type WalletConnectLayout, type WalletConnectSelection } from "@/components/AddAccount/WalletConnectSetup";
import { OnboardingCanvas, OnboardingFooter, OnboardingHeader } from "./OnboardingShell";
import { WALLET_CONNECT_STEPS } from "./onboardingTypes";

export function WalletConnectOnboardingStep({ initializationId, onBack, onCollect, error, previous }: {
  initializationId: string;
  onBack: () => void;
  onCollect: (selection: WalletConnectSelection) => void;
  error?: string;
  previous: WalletConnectSelection | null;
}) {
  const [ready, setReady] = useState(false);
  const [failure, setFailure] = useState("");
  useEffect(() => {
    let active = true;
    // Retire any previous wallet identity before generating the QR. This
    // reserves fresh setup only, without creating credentials or accounts.
    void chrome.runtime.sendMessage({ type: "beginOnboardingInitialization", initializationId })
      .then(result => {
        if (!active) return;
        if (!result?.success || result.initializationId !== initializationId) {
          throw new Error(result?.error || "Unable to start wallet setup");
        }
        setReady(true);
      }).catch(cause => { if (active) setFailure(cause.message); });
    return () => { active = false; };
  }, [initializationId]);

  const renderLayout: WalletConnectLayout = (content, action) => (
    <OnboardingCanvas
      steps={WALLET_CONNECT_STEPS}
      currentStep={1}
      onStepClick={onBack}
      header={<OnboardingHeader step={1} onBack={onBack} />}
      footer={action && <OnboardingFooter>{action}</OnboardingFooter>}
    >
      <VStack align="stretch" spacing={2}>
        <HStack spacing={2.5}>
          <WalletConnectLogoIcon boxSize="28px" color="accent.secondary" aria-hidden="true" />
          <Text as="h1" fontSize="2xl" fontWeight="700" letterSpacing="-0.02em">WalletConnect</Text>
        </HStack>
        {error && !failure && <Text role="alert" color="status.error.emphasis" fontSize="sm">{error}</Text>}
        {content}
      </VStack>
    </OnboardingCanvas>
  );

  if (failure) return renderLayout(<Text role="alert" color="status.error.emphasis">{failure}</Text>);
  if (!ready) return renderLayout(<Spinner alignSelf="center" label="Preparing setup" />);
  return (
    <WalletConnectSetup previous={previous} initializationId={initializationId}
      onBack={onBack} onCollect={onCollect} renderLayout={renderLayout} />
  );
}
