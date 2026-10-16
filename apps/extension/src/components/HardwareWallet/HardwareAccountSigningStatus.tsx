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
  if (accountType === "ledger") {
    return <LedgerSigningStatus active={active} />;
  }
  if (accountType !== "trezor") return null;
  return <TrezorSigningStatus active={active} />;
}
