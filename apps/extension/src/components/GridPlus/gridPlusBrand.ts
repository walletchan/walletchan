import type { HardwareWalletBrand } from "@/components/HardwareWallet/types";

export const GRIDPLUS_HARDWARE_WALLET_BRAND = {
  name: "GridPlus",
  logoAssets: {
    lettermark: "/gridplus-symbol.svg",
    wordmark: "/gridplus-wordmark.svg",
  },
  logoAspectRatios: {
    lettermark: 656.49 / 290,
    wordmark: 656.49 / 290,
  },
} satisfies HardwareWalletBrand;
