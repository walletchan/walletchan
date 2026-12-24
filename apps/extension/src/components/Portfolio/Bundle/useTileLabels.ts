import { useLayoutEffect, useRef, useState } from "react";
import { layoutShares, type Share } from "./distribution";

export function useTileLabels(shares: Share[], total: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setSize(entry.contentRect));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const tiles = layoutShares(shares, size.height > 0 ? size.width / size.height : 2).map(
    (tile, index) => {
      const percent = (100 * tile.valueUsd) / total;
      const label = percent < 0.1 ? "<0.1%" : Number(percent.toFixed(1)) + "%";
      const width = (tile.width * size.width) / 100 - 9;
      const height = (tile.height * size.height) / 100 - 3;
      const nameWidth = Math.max(1, tile.symbol.length * 0.8);
      const valueWidth = label.length * 0.66;
      const inline = height < 29 && width >= (nameWidth + valueWidth + 0.6) * 11;
      const showValue = inline || (height >= 29 && width >= valueWidth * 11);
      const font = Math.min(
        20,
        Math.floor(
          Math.min(
            width / (inline ? nameWidth + valueWidth + 0.6 : nameWidth),
            height / (showValue && !inline ? 2.5 : 1.05),
          ),
        ),
      );
      return { ...tile, index, label, inline, showValue, font, small: font < 11 };
    },
  );
  return { ref, tiles };
}
