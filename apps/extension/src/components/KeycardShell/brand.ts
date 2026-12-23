import type { HardwareWalletBrand } from "../HardwareWallet/types";

export const shellBrand: HardwareWalletBrand = {
  name: "Keycard Shell",
  logoAssets: { lettermark: "/keycard-shell-symbol.svg", wordmark: "/keycard-shell-wordmark.svg" },
  logoAspectRatios: { lettermark: 1, wordmark: 488 / 205 },
};
