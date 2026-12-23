import { shellBrand } from "@/components/KeycardShell/brand";
import { HardwareWalletSigningStatus } from "@/components/HardwareWallet/HardwareWalletSigningStatus";
import { GridPlusSigningStatus } from "@/components/GridPlus/GridPlusSigningStatus";
import { LedgerSigningStatus } from "@/components/Ledger/LedgerSigningStatus";
import { TrezorSigningStatus } from "@/components/Trezor/TrezorSigningStatus";

export function HardwareAccountSigningStatus({
  accountType,
  active,
}: {
  accountType?: string;
  active: boolean;
}) {
  if (accountType === "gridplus") return <GridPlusSigningStatus active={active} />;
  if (accountType === "keycardShell") return <HardwareWalletSigningStatus active={active} brand={shellBrand} message="Scan the request with your Keycard Shell" />;
  if (accountType === "ledger") {
    return <LedgerSigningStatus active={active} />;
  }
  if (accountType !== "trezor") return null;
  return <TrezorSigningStatus active={active} />;
}
