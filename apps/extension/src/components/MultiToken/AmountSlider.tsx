import { BalanceSlider } from "../shared/AmountControls";
import { balanceSlider, type InputAsset } from "./model";

export function AmountSlider({ item, network, update }: {
  item: InputAsset;
  network: string;
  update: (amount: string, max: boolean) => void;
}) {
  const { position, discretePercent, max, amountAt } = balanceSlider(item);
  if (!max) return null;
  return (
    <BalanceSlider
      label={item.token.symbol + " balance on " + network}
      sliderValue={position}
      max={max}
      discretePercent={discretePercent}
      onSliderChange={(step) => update(step ? amountAt(step) : "", step === max)}
    />
  );
}
