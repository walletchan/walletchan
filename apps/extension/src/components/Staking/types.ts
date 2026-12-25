import type { Account, SafeBunkerAccount } from "@/chrome/types";
import type { PreparedSwapPlan } from "@/components/Swap/swapViewTypes";
import type { Signer } from "@/components/MultiToken/prepare";

export type StakingMode = "stake" | "unstake";
export type StakingAccountType = Account["type"];

export interface StakingApy {
  totalApy: number;
  wchanApy: number;
  wethApy: number;
}

export interface StakingState {
  wchanBalance: bigint;
  stakedBalance: bigint;
  allowance: bigint;
  penaltyBps: bigint;
  lastDepositTimestamp: bigint;
  earnedWeth: bigint;
  previewAmount: bigint | null;
}

export interface PreparedStakingPlan extends Pick<PreparedSwapPlan, "transactions" | "batchTx" | "delegation"> {
  bunkerRequestId?: string;
  action: "stake" | "unstake" | "claim";
  amount: bigint;
  signer: Signer | null;
}

export interface StakingScreenProps {
  bunkerAccount?: SafeBunkerAccount;
  isPopup?: boolean;
  fromAddress: string;
  accountId?: string;
  accountType: StakingAccountType;
  onBuyWchan?: () => void;
  onBack: () => void;
  onTransactionInitiated: (txId?: string) => void;
}
