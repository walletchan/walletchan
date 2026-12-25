import type { SafeBunkerAccount } from "@/chrome/types";
import { BunkerAccountScreen } from "@/components/SafeBunker/BunkerAccountScreen";
import { VStack } from "@chakra-ui/react";
import { StakingReviewScreen } from "./StakingReviewScreen";
import type { PreparedStakingPlan } from "./types";

/** Staking uses the same Bunker execution/rotation boundary as Send and Swap. */
export function BunkerStakingReview({ account, plan, priceUsd, onBack, onSubmitted, isPopup }: {
  account: SafeBunkerAccount; plan: PreparedStakingPlan; priceUsd: number;
  onBack: () => void; onSubmitted: (txId?: string) => void; isPopup?: boolean;
}) {
  if (!plan.bunkerRequestId) return null;
  return <BunkerAccountScreen key={plan.bunkerRequestId} account={account} initialRequestId={plan.bunkerRequestId}
    isPopup={isPopup} rejectOnBack onBack={onBack} onSubmitted={onSubmitted}
    presentation={{ title: `Review ${plan.action}`, confirmLabel: "Confirm", rejectLabel: "Back", blocked: false,
      content: estimated => <VStack align="stretch" spacing={4}>
        <StakingReviewScreen embedded plan={plan} owner={account.address} accountType="safeBunker" priceUsd={priceUsd}
          submitting={false} onBack={onBack} onConfirm={() => {}} />
        {estimated}
      </VStack> }} />;
}
