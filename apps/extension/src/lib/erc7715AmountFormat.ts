export function compactDecimal(value: string): string {
  const [whole, fraction = ""] = value.split(".");
  const compactFraction = fraction.slice(0, 6).replace(/0+$/u, "");
  return compactFraction ? `${whole}.${compactFraction}` : whole;
}

export const FREQUENCY_OPTIONS = [
  { label: "Hourly", period: "hour", seconds: 60 * 60 },
  { label: "Daily", period: "day", seconds: 24 * 60 * 60 },
  { label: "Weekly", period: "week", seconds: 7 * 24 * 60 * 60 },
  { label: "Biweekly", period: "2 weeks", seconds: 14 * 24 * 60 * 60 },
  { label: "Monthly", period: "month", seconds: 30 * 24 * 60 * 60 },
  { label: "Yearly", period: "year", seconds: 365 * 24 * 60 * 60 },
] as const;

export function periodName(seconds: number | null | undefined): string | undefined {
  return FREQUENCY_OPTIONS.find((option) => option.seconds === seconds)?.period;
}
