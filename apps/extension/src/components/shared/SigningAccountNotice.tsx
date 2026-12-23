import { createContext, useContext } from "react";
import { Tooltip } from "@chakra-ui/react";
import { InfoOutlineIcon } from "@chakra-ui/icons";

export const WalletAddressContext = createContext<string | undefined>(undefined);

export function SigningAccountNotice({ address }: { address?: string }) {
  const wallet = useContext(WalletAddressContext);
  if (!address || !wallet || address.toLowerCase() === wallet.toLowerCase()) return null;
  const label = "Address is different from the currently selected account in the wallet.";
  return (
    <Tooltip label={label} hasArrow placement="top">
      <InfoOutlineIcon tabIndex={0} aria-label={label} ml={1} color="accent.highlight" boxSize="14px" />
    </Tooltip>
  );
}
