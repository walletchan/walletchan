import { refillFeeHint } from "@/constants/refillAmount";
import { useState } from "react";
import { RefreshQuoteButton } from "@/components/GasTank/useRefillChoice";
import { Box } from "@chakra-ui/react";
import { FeeBalance } from "@/components/FeePayment/FeePaymentSelector";
import { VIEM_CHAINS } from "@/constants/chainRegistry";
import { Fuel } from "./GasTankPreview";

export function useTankPreviewFunding(scenario: string, chainId: number, chainName?: string) {
  const refillChain = VIEM_CHAINS[chainId];
  const [tankSelected, setTankSelected] = useState(false);
  const [refreshed, setRefreshed] = useState(false);
  const low = scenario === "gas-tank-low";
  const quoteError = !refreshed && (scenario === "gas-tank-expired" || scenario === "gas-tank-unavailable");
  const funding = {
    choice: {
      id: "gas-tank",
      label: "Gas Tank",
      isSelected: tankSelected,
      unavailable: low ? { reason: "Insufficient balance · $1.03 needed" } : quoteError ? {
        reason: scenario === "gas-tank-expired" ? "Relay quote expired" : "Relay quote unavailable",
        action: <RefreshQuoteButton onClick={() => setRefreshed(true)} />,
      } : undefined,
      description: <FeeBalance>{low ? "$0.42" : "$24.82"}</FeeBalance>,
      icon: <Box color="accent.highlight" display="flex" justifyContent="center" w="24px"><Fuel /></Box>,
    },
    feeHint: refillChain
      ? refillFeeHint({ usd: "1.00", fee: "0.004331", baseGasCap: chainId === 8453 ? "0.05" : undefined },
          refillChain.nativeCurrency.symbol, chainName || refillChain.name)
      : undefined,
    onSelect: setTankSelected,
  };
  return { funding, tankSelected };
}
