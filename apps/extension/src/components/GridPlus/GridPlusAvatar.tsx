import { HardwareWalletAvatar } from "@/components/HardwareWallet/HardwareWalletAvatar";
import { GRIDPLUS_HARDWARE_WALLET_BRAND } from "./gridPlusBrand";

export function GridPlusAvatar({ size = 40 }: { size?: number }) {
  return (
    <HardwareWalletAvatar
      brand={GRIDPLUS_HARDWARE_WALLET_BRAND}
      size={size}
    />
  );
}
