/** Keep Home and End available when a typed amount rounds to either end. */
export function balanceSliderPosition(amount: number, balance: number): number {
  if (!(amount > 0 && balance > 0)) return 0;
  if (amount >= balance) return 100;
  const percent = Math.round(amount / balance * 100);
  return percent === 0 ? 0.1 : percent === 100 ? 99.9 : percent;
}

export function balanceSliderLabel(position: number): string {
  if (position > 0 && position < 1) return "<1%";
  if (position > 99 && position < 100) return ">99%";
  return position + "%";
}
