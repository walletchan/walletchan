import NumberFlow, { type Format } from "@number-flow/react";
import { formatUsd } from "@/lib/currencyFormatUtils";

const PORTFOLIO_VALUE_FORMAT: Format = {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
};

export const PORTFOLIO_VALUE_TIMING = {
  duration: 220,
  easing: "cubic-bezier(0.23, 1, 0.32, 1)",
};

export function AnimatedPortfolioValue({ value, hideValue }: { value: number; hideValue: boolean }) {
  if (hideValue) return <>{formatUsd(value, { hide: true })}</>;
  const belowCent = value > 0 && value < 0.01;
  return (
    <NumberFlow
      value={belowCent ? 0.01 : value}
      locales="en-US"
      format={PORTFOLIO_VALUE_FORMAT}
      prefix={belowCent ? "<$" : "$"}
      transformTiming={PORTFOLIO_VALUE_TIMING}
      spinTiming={PORTFOLIO_VALUE_TIMING}
      opacityTiming={{ duration: 120, easing: "ease-out" }}
      willChange
    />
  );
}
