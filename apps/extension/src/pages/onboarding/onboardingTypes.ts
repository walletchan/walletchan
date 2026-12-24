export type OnboardingStep =
  | "welcome"
  | "ethereumRpc"
  | "accountType"
  | "bankrSetup"
  | "privateKey"
  | "seedPhrase"
  | "walletConnect"
  | "viewOnly"
  | "safeBunker"
  | "safe"
  | "ledger" | "keycardShell"
  | "gridplus"
  | "trezor"
  | "bunkerDiscovery"
  | "password"
  | "success";

export type AccountTypeChoice =
  | "seedPhrase"
  | "privateKey"
  | "walletConnect"
  | "viewOnly"
  | "safeBunker"
  | "safe"
  | "ledger" | "keycardShell"
  | "gridplus"
  | "trezor"
  | "bankr";

export type OnboardingErrors = {
  apiKey?: string;
  privateKey?: string;
  walletAddress?: string;
  viewOnlyAddress?: string;
  password?: string;
  confirmPassword?: string;
};

export const ACCOUNT_SETUP_STEPS = {
  walletConnect: "walletConnect", bankr: "bankrSetup", privateKey: "privateKey", seedPhrase: "seedPhrase",
  keycardShell: "keycardShell", gridplus: "gridplus", viewOnly: "viewOnly", ledger: "ledger", trezor: "trezor", safe: "safe", safeBunker: "safeBunker",
} as const satisfies Record<AccountTypeChoice, OnboardingStep>;

export const BUNKER_ONBOARDING_STEPS = [
  { title: "Choose account" }, { title: "Add details" }, { title: "Secure wallet" }, { title: "Import Bunkers" },
];

export const WALLET_CONNECT_STEPS = [
  { title: "Choose account" }, { title: "Connect wallet" }, { title: "Secure wallet" },
];
