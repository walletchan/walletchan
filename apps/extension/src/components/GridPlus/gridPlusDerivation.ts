import { DERIVATION_LABELS } from "../HardwareWallet/derivationLabels";
import type { HardwareWalletDerivationOption } from "@/components/HardwareWallet/types";
import type { GridPlusDerivationScheme } from "@/chrome/gridplus/derivation";

export const GRIDPLUS_DERIVATION_OPTIONS: ReadonlyArray<
  HardwareWalletDerivationOption<GridPlusDerivationScheme>
> = [
  {
    value: "standard",
    label: DERIVATION_LABELS.bip44,
    path: "m/44'/60'/0'/0/{index}",
  },
  {
    value: "account",
    label: DERIVATION_LABELS.ledgerLive,
    path: "m/44'/60'/{index}'/0/0",
  },
  {
    value: "legacy",
    label: DERIVATION_LABELS.legacyMew,
    path: "m/44'/60'/0'/{index}",
  },
];
