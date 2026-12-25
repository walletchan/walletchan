import type { AccountType } from "@/components/AddAccountTypeGrid";

export const accountTypeTitles: Record<AccountType, string> = {
  privateKey: "Private key",
  seedPhrase: "Seed phrase",
  keycardShell: "Keycard Shell",
  ledger: "Ledger",
  trezor: "Trezor",
  gridplus: "GridPlus",
  walletConnect: "WalletConnect",
  bankr: "Bankr API",
  impersonator: "View-only account",
  safe: "Safe",
  safeBunker: "Safe Bunker",
};
