import assert from "node:assert/strict";
import test from "node:test";
import { calendar, dailyChanges } from "../../src/components/Portfolio/Heatmap/model";

const point = (date: string, totalValueUsd: number) => ({
  timestamp: Date.parse(date + "Z"), totalValueUsd,
});

test("UTC closes include the prior year, intraday refreshes and signed balances", () => {
  const days = dailyChanges([
    point("2023-12-31T23:59", 10),
    point("2024-01-01T00:00", 9),
    point("2024-01-01T23:00", -2),
    point("2024-01-02T20:00", -2),
    point("2024-01-03T01:00", 3),
  ]);
  const jan = calendar(days, 2024, 0);
  assert.deepEqual(jan.cells.slice(0, 4).map(cell => cell.change), [-12, 0, 5, null]);
  assert.deepEqual([jan.total, jan.count, jan.peak], [-7, 3, 12]);
});

test("unrecorded days never absorb gaps or become flat days", () => {
  const days = dailyChanges([
    point("2024-02-01T05:00", 123),
    point("2024-02-29T01:00", 900),
    point("2024-02-29T02:00", 908),
    point("2024-03-01T02:00", 901),
  ]);
  const feb = calendar(days, 2024, 1);
  assert.equal(feb.cells.length, 29);
  assert.equal(feb.cells[0].recorded, true);
  assert.equal(feb.cells[0].change, null);
  assert.equal(feb.cells[1].recorded, false);
  assert.equal(feb.total, 8);
  const year = calendar(days, 2024, null);
  assert.equal(year.cells.length, 12);
  assert.deepEqual(year.cells.slice(0, 3).map(cell => cell.change), [null, 8, -7]);
  assert.equal(year.total, 1);
  assert.equal(calendar(new Map(), 2025, 1).count, 0);
});

test("percentage mode uses the first comparable balance, not a sum of percentages", () => {
  const days = dailyChanges([
    point("2025-01-30T08:00", 100),
    point("2025-01-31T10:00", 120),
    point("2025-02-01T10:00", 90),
    point("2025-02-02T10:00", 99),
  ]);
  const feb = calendar(days, 2025, 1);
  assert.deepEqual(feb.cells.slice(0, 3).map(c => c.percent), [-25, 10, null]);
  assert.equal(feb.totalPercent, -17.5);
  const year = calendar(days, 2025, null);
  assert.deepEqual(year.cells.slice(0, 2).map(c => c.percent), [20, -17.5]);
  assert.equal(year.totalPercent, -1);
});

test("zero and negative openings keep their changes without false percentages", () => {
  const days = dailyChanges([
    point("2025-01-01T03:00", 0),
    point("2025-01-02T03:00", -1),
    point("2025-01-03T03:00", 5),
    point("2025-01-04T03:00", 5),
  ]);
  const jan = calendar(days, 2025, 0);
  assert.deepEqual(jan.cells.slice(0, 4).map(c => c.percent), [null, null, null, 0]);
  assert.equal(jan.totalPercent, null);
  assert.equal(jan.total, 5);
});
