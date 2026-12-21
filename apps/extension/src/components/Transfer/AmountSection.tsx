import { AmountEntry } from "../shared/AmountControls";
import type { PortfolioToken } from "@/chrome/portfolio/api";
import { formatUsd } from "@/lib/currencyFormatUtils";
import { formatTokenAmount } from "./formatting";
import type { TransferPreparation } from "./hooks/useTransferPreparation";

interface AmountSectionProps {
  token: PortfolioToken | null;
  preparation: TransferPreparation;
  insufficient: boolean;
}

export function AmountSection({ token, preparation, insufficient }: AmountSectionProps) {
  const {
    amount,
    updateAmount,
    isUsdMode,
    setMaxAmount,
    isMaxAmountReady,
    toggleAmountMode,
    hasPrice,
  } = preparation;
  const parsedAmount = parseFloat(amount);
  const convertedAmount =
    token && amount && parsedAmount > 0 && hasPrice
      ? isUsdMode
        ? `${formatTokenAmount(parsedAmount / token.priceUsd)} ${token.symbol.toUpperCase()}`
        : formatUsd(parsedAmount * token.priceUsd)
      : null;
  const canToggleMode = Boolean(token && hasPrice);
  const modeSwitchLabel =
    convertedAmount ??
    (isUsdMode ? token?.symbol.toUpperCase() ?? "TOKEN" : "USD");

  return (
    <AmountEntry
      id="send-amount"
      label="Amount"
      invalid={insufficient}
      amount={amount}
      token={token}
      sliderLabel="Percentage of balance to send"
      sliderValue={preparation.balanceNum > 0 ? preparation.sliderValue : undefined}
      onSliderChange={preparation.handleSliderChange}
      isUsdMode={isUsdMode}
      canToggleMode={canToggleMode}
      modeSwitchLabel={modeSwitchLabel}
      maxReady={isMaxAmountReady}
      onAmountChange={updateAmount}
      onToggleMode={toggleAmountMode}
      onMax={setMaxAmount}
    />
  );
}
