import { type BoxProps } from "@chakra-ui/react";
import { HardwareWalletLogo } from "@/components/HardwareWallet/HardwareWalletLogo";
import type { HardwareWalletLogoVariant } from "@/components/HardwareWallet/types";
import { GRIDPLUS_HARDWARE_WALLET_BRAND } from "./gridPlusBrand";

export function GridPlusLogo({
  variant = "wordmark",
  ...props
}: BoxProps & { variant?: HardwareWalletLogoVariant }) {
  return (
    <HardwareWalletLogo
      brand={GRIDPLUS_HARDWARE_WALLET_BRAND}
      variant={variant}
      {...props}
    />
  );
}
