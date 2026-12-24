// Choose the most prominent color family in a small raster sample. Downweight
// neutral backgrounds so a colored mark on a white circle retains its hue.
export function iconColor(pixels: Uint8ClampedArray): string | undefined {
  const bins = new Map<number, { weight: number; rgb: number[] }>();
  for (let i = 0; i < pixels.length; i += 4) {
    const alpha = pixels[i + 3] / 255;
    if (alpha < 0.5) continue;
    const r = pixels[i],
      g = pixels[i + 1],
      b = pixels[i + 2];
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    const weight = alpha * (chroma < 28 ? 0.12 : 1 + chroma / 100);
    const key = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5);
    const bin = bins.get(key) ?? { weight: 0, rgb: [0, 0, 0] };
    bin.weight += weight;
    for (let c = 0; c < 3; c++) bin.rgb[c] += pixels[i + c] * weight;
    bins.set(key, bin);
  }
  const dominant = [...bins.values()].sort((a, b) => b.weight - a.weight)[0];
  if (!dominant) return;
  const rgb = dominant.rgb.map((sum) => sum / dominant.weight);
  // Keep white labels above 4.5:1 contrast, even on bright icons.
  const linear = (v: number) => (v <= 10.314 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  const luminance = () => 0.2126 * linear(rgb[0]) + 0.7152 * linear(rgb[1]) + 0.0722 * linear(rgb[2]);
  // Lift near-black icons away from the dark wallet surface.
  while (luminance() < 0.05) {
    for (let c = 0; c < 3; c++) rgb[c] = rgb[c] * 0.95 + 12.75;
  }
  while (luminance() > 0.175) {
    for (let c = 0; c < 3; c++) rgb[c] *= 0.95;
  }
  return `rgb(${rgb.map(Math.round).join(", ")})`;
}
