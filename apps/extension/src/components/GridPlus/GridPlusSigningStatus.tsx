import { HardwareWalletSigningStatus } from "@/components/HardwareWallet/HardwareWalletSigningStatus";
import { GRIDPLUS_HARDWARE_WALLET_BRAND } from "./gridPlusBrand";

export function GridPlusSigningStatus({ active }: { active: boolean }) {
  return (
    <HardwareWalletSigningStatus
      active={active}
      brand={GRIDPLUS_HARDWARE_WALLET_BRAND}
      message="Sign the request with your GridPlus"
    />
  );
}
