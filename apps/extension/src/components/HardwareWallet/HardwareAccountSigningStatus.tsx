import { shellBrand } from "@/components/KeycardShell/brand";
import { HardwareWalletSigningStatus } from "@/components/HardwareWallet/HardwareWalletSigningStatus";
import { GRIDPLUS_HARDWARE_WALLET_BRAND } from "@/components/GridPlus/gridPlusBrand";
import { LedgerSigningStatus } from "@/components/Ledger/LedgerSigningStatus";
import { TrezorSigningStatus } from "@/components/Trezor/TrezorSigningStatus";

export function HardwareAccountSigningStatus({
  accountType,
  active,
}: {
  accountType?: string;
  active: boolean;
}) {
  if (accountType === "gridplus") return <HardwareWalletSigningStatus active={active} brand={GRIDPLUS_HARDWARE_WALLET_BRAND} message="Sign the request with your GridPlus" />;
  if (accountType === "keycardShell") return <HardwareWalletSigningStatus active={active} brand={shellBrand} message="Scan the request with your Keycard Shell" />;
  if (accountType === "ledger") {
    return <LedgerSigningStatus active={active} />;
  }
  if (accountType !== "trezor") return null;
  return <TrezorSigningStatus active={active} />;
}
