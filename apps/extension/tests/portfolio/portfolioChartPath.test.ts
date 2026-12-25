import assert from "node:assert/strict";
import test from "node:test";
import { buildPortfolioChartPath, smoothPortfolioChartPoints } from "../../src/components/portfolioChartPath";

test("keeps curve handles inside tightly clustered timestamp segments", () => {
  const path = buildPortfolioChartPath([
    { x: 0, y: 10 },
    { x: 70, y: 8 },
    { x: 71, y: 55 },
    { x: 100, y: 45 },
  ]);

  assert.match(path, /C 70\.33333333333333 8 70\.66666666666667 55 71 55/);
});

test("uses elapsed time when smoothing unevenly spaced rising samples", () => {
  const path = buildPortfolioChartPath([
    { x: 0, y: 50 },
    { x: 10, y: 40 },
    { x: 90, y: 20 },
    { x: 100, y: 10 },
  ]);

  // The tangent at x=10 is weighted by the 10/80 timestamp gaps. It should
  // gently leave the sample, rather than using an equal-spacing Catmull slope.
  assert.match(path, /C 3\.3333333333333335 46\.666666666666664 6\.666666666666666 41\.578947368421055 10 40/);
});

test("does not curve beyond either endpoint value", () => {
  const path = buildPortfolioChartPath([
    { x: 0, y: 20 },
    { x: 40, y: 5 },
    { x: 60, y: 58 },
    { x: 100, y: 10 },
  ]);

  assert.match(path, /C 13\.333333333333334 15 26\.666666666666664 5 40 5/);
  assert.match(path, /C 46\.666666666666664 5 53\.333333333333336 58 60 58/);
});

test("falls back to a straight segment for duplicate x positions", () => {
  assert.equal(
    buildPortfolioChartPath([
      { x: 10, y: 20 },
      { x: 10, y: 40 },
    ]),
    "M 10 20 L 10 40",
  );
});

test("softens short spikes and dips without moving timestamps or changing raw values", () => {
  const raw = [20, 20, 50, 20, 20, 20, 20, 0, 20, 20].map(
    (y, x) => ({ x, y }),
  );
  const points = smoothPortfolioChartPoints(raw);
  assert.deepEqual(points.map(p => p.x), raw.map(p => p.x));
  assert.deepEqual(points[0], raw[0]);
  assert.deepEqual(points.at(-1), raw.at(-1));
  assert.ok(points[2].y > 20 && points[2].y < 35);
  assert.ok(points[7].y > 10 && points[7].y < 20);
  assert.equal(raw[2].y, 50);
  assert.equal(raw[7].y, 0);
});

test("preserves sustained levels separated by recording gaps", () => {
  const points = [0, 1, 2, 90, 91, 100].map(x => ({ x, y: x < 90 ? 10 : 40 }));
  assert.deepEqual(smoothPortfolioChartPoints(points), points);
});
