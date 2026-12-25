import type { PortfolioChartSnapshot } from "../usePortfolioChartSnapshots";

const DAY = 86_400_000;

export interface HeatDay {
  first: number;
  close: number;
  change: number | null;
}

// Use the same UTC boundary as storage. Never assign a multi-day gap to one day.
export function dailyChanges(history: readonly PortfolioChartSnapshot[]) {
  const days = new Map<number, HeatDay>();
  for (const { timestamp, totalValueUsd } of history) {
    const key = Math.floor(timestamp / DAY) * DAY;
    const existing = days.get(key);
    const first = days.get(key - DAY)?.close ?? existing?.first;
    days.set(key, {
      first: first ?? totalValueUsd,
      close: totalValueUsd,
      change: first === undefined ? null : totalValueUsd - first,
    });
  }
  return days;
}

// Divide the same tracked change shown in USD by its opening balance.
// A missing, zero or negative base cannot give a meaningful return.
function percent(change: number | null, opening: number | null) {
  if (change === null || opening === null || opening <= 0) return null;
  const result = (change / opening) * 100;
  return Number.isFinite(result) ? result : null;
}

export function calendar(days: Map<number, HeatDay>, year: number, month: number | null) {
  const start = Date.UTC(year, month ?? 0, 1);
  const end = Date.UTC(year, month === null ? 12 : month + 1, 1);
  const cells = Array.from({ length: month === null ? 12 : (end - start) / DAY }, (_, i) => ({
    date: new Date(month === null ? Date.UTC(year, i, 1) : start + i * DAY),
    change: null as number | null,
    opening: null as number | null,
    recorded: false,
  }));
  let opening: number | null = null;
  let count = 0;
  let total = 0;
  for (const [key, day] of days) {
    if (key < start || key >= end) continue;
    const cell = cells[month === null ? new Date(key).getUTCMonth() : (key - start) / DAY];
    cell.recorded = true;
    if (day.change === null) continue;
    opening ??= day.first;
    cell.opening ??= day.first;
    cell.change = (cell.change ?? 0) + day.change;
    count++;
    total += day.change;
  }
  const peak = Math.max(...cells.map(cell => Math.abs(cell.change ?? 0)));
  return {
    cells: cells.map(cell => ({ ...cell, percent: percent(cell.change, cell.opening) })),
    count, total, peak, totalPercent: percent(total, opening),
  };
}
