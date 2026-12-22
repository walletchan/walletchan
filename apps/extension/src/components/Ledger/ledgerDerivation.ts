import { DERIVATION_LABELS } from "../HardwareWallet/derivationLabels";
import type { HardwareWalletDerivationOption } from "@/components/HardwareWallet/types";

export type LedgerDerivationScheme = "ledgerLive" | "bip44" | "legacyMew";

export const LEDGER_DERIVATION_OPTIONS: ReadonlyArray<
  HardwareWalletDerivationOption<LedgerDerivationScheme>
> = [
  { value: "ledgerLive", label: DERIVATION_LABELS.ledgerLive, path: "m/44'/60'/n'/0/0" },
  { value: "bip44", label: DERIVATION_LABELS.bip44, path: "m/44'/60'/0'/0/n" },
  { value: "legacyMew", label: DERIVATION_LABELS.legacyMew, path: "m/44'/60'/0'/n" },
];
