import type { PortfolioToken } from "@/chrome/portfolio/api";
import type { Account } from "@/chrome/types";

export type TransferAccountType =
  | "walletConnect"
  | "bankr"
  | "privateKey"
  | "seedPhrase"
  | "ledger" | "keycardShell"
  | "trezor" | "gridplus"
  | "impersonator"
  | "safe"
  | "safeBunker";

export interface TokenTransferProps {
  accountId?: string;
  token?: PortfolioToken | null;
  fromAddress: string;
  chainId: number;
  accountType: TransferAccountType;
  accounts?: Account[];
  selectableChainIds?: ReadonlySet<number>;
  onBack: () => void;
  onSafeProposalCreated?: (id: string) => void;
  onTransferInitiated: (sponsored?: boolean, txId?: string) => void;
}

export interface SponsoredTransferFailure {
  message: string;
  outcomeUncertain: boolean;
}
