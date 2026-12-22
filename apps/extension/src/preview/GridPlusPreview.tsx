import { previewGridPlusAccount as account } from "./gridPlusFixtures";
import { encodeFunctionData, parseAbi, zeroAddress, type Hex } from "viem";
import { AppHeader, AppScreen, ScreenBody } from "@/components/ui";
import GridPlusSetupScreen from "@/components/GridPlus/GridPlusSetupScreen";
import GridPlus7702Setting from "@/components/GridPlus/GridPlus7702Setting";
import TransactionConfirmation from "@/components/TransactionConfirmation";
import BatchTransactionConfirmation from "@/components/BatchTransactionConfirmation";
import SignatureRequestConfirmation from "@/components/SignatureRequestConfirmation";
import { buildDelegationRequest } from "@/chrome/delegation/requestConstruction";
import { GridPlusOnboardingStep } from "@/pages/onboarding/GridPlusOnboardingStep";
import { EIP_7702_DEFAULT_DELEGATE } from "@/constants/chainRegistry";
import { createPreviewTxRequest, createPreviewBatchScenario, createPreviewSignatureScenario, getPreviewWallet, previewBaseUsdc, previewSpender } from "./fixtures";

const noop = () => {};
const wallet = getPreviewWallet("privateKey");
const recipient = previewSpender.toLowerCase() as Hex;

export default function GridPlusPreview({ scenario }: { scenario: string }) {
  if (scenario === "onboard") return <GridPlusOnboardingStep onBack={noop} onProgressStepClick={noop} onCollect={async () => {}} />;
  if (scenario === "setup" || scenario === "connection-error") {
    return <GridPlusSetupScreen onBack={noop} onComplete={async () => {}} />;
  }
  if (scenario === "preference") return <AppScreen>
    <AppHeader title="GridPlus" onBack={noop} />
    <ScreenBody pt={5}><GridPlus7702Setting account={account} onUpdated={noop} /></ScreenBody>
  </AppScreen>;
  const common = { accountType: account.type, currentIndex: 0, totalCount: 1, isInSidePanel: false,
    onRejectAll: noop, onBack: noop, onConfirmed: noop, onRejected: noop, onNavigate: noop };
  if (scenario === "first-batch") {
    const batch = createPreviewBatchScenario("privateKey", "default");
    return <BatchTransactionConfirmation {...common} accountAddress={wallet.address}
      batchRequest={{ ...batch, accountType: account.type }} />;
  }
  if (scenario === "signature") {
    const request = createPreviewSignatureScenario("privateKey", "default");
    return <SignatureRequestConfirmation {...common} onCancelled={noop} sigRequest={{ ...request, accountType: account.type }} />;
  }
  if (["set", "custom", "revoke"].includes(scenario)) {
    const request = buildDelegationRequest(account, { id: "preview-delegation", chainId: 8453, chainName: "Base",
      timestamp: Date.now(), kind: scenario === "revoke" ? "revoke" : "setDelegate",
      targetDelegate: scenario === "revoke" ? zeroAddress : scenario === "custom" ? recipient : EIP_7702_DEFAULT_DELEGATE });
    return <TransactionConfirmation {...common} txRequest={request} />;
  }
  const data = scenario === "native" ? "0x" : scenario === "deployment" ? "0x60006000f3"
    : scenario === "partial" ? encodeFunctionData({
        abi: parseAbi(["function deposit(address recipient,bytes extraData)"]),
        functionName: "deposit", args: [recipient, "0xdeadbeef"],
      }) : "0x12345678";
  const request = createPreviewTxRequest("privateKey", {
    accountType: account.type,
    tx: { to: scenario === "deployment" ? undefined : scenario === "native" ? recipient : previewBaseUsdc,
      data, value: scenario === "native" ? "0x2386f26fc10000" : "0x0" },
  });
  return <TransactionConfirmation {...common} txRequest={request} />;
}
