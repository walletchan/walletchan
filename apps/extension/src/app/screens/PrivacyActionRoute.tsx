import AppFeatureFrame from "@/app/AppFeatureFrame";
import type { Account } from "@/chrome/types";
import { ShieldView } from "@/app/lazyScreens";
import type { PrivacyActionMode } from "@/components/ShieldView";
import type { UnshieldEntryTarget, UnshieldOperation } from "@/components/Shield/model/unshield";
import type { ShieldSourceAccount } from "@/components/Shield/model/shieldQuote";

interface PrivacyActionRouteProps {
  isFullscreenTab: boolean;
  mode: PrivacyActionMode;
  unshieldTarget: UnshieldEntryTarget | null;
  account: ShieldSourceAccount | null;
  accounts: Account[];
  onBack: () => void;
  onUnlockRequired: () => void;
  onOpenBiometricSettings: () => void;
  onUnshieldSubmitted: (operation: UnshieldOperation) => void;
}

/** App-owned frame adapter for the Shield, Unshield, and deposit-status screens. */
export default function PrivacyActionRoute({
  isFullscreenTab,
  mode,
  unshieldTarget,
  account,
  accounts,
  onBack,
  onUnlockRequired,
  onOpenBiometricSettings,
  onUnshieldSubmitted,
}: PrivacyActionRouteProps) {
  return (
    <AppFeatureFrame isFullscreenTab={isFullscreenTab}>
      <ShieldView
        key={`${mode}:${unshieldTarget?.operationId ?? ""}`}
        mode={mode}
        unshieldTarget={unshieldTarget}
        onBack={onBack}
        onUnlockRequired={onUnlockRequired}
        onOpenBiometricSettings={onOpenBiometricSettings}
        onUnshieldSubmitted={onUnshieldSubmitted}
        account={account}
        accounts={accounts}
      />
    </AppFeatureFrame>
  );
}
