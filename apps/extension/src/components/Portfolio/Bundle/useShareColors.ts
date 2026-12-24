import { useEffect, useRef, useState } from "react";
import { getCachedAvatarDataUrlSync, subscribeAvatarCache } from "@/lib/avatarCacheClient";
import { sanitizeTrustedRendererImageSrc } from "@/lib/remoteImagePolicy";
import { iconColor } from "./iconColor";
import type { Share } from "./distribution";

async function sample(src: string) {
  const image = new Image();
  image.src = src;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 24;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.drawImage(image, 0, 0, 24, 24);
  return iconColor(ctx.getImageData(0, 0, 24, 24).data);
}

export function useShareColors(shares: Share[]) {
  const [colors, setColors] = useState(new Map<string, string>());
  const samples = useRef(new Map<string, Promise<string | undefined>>());
  useEffect(() => {
    let cancelled = false;
    const seen = new Set<string>();
    function update() {
      for (const { logoUrl } of shares) {
        if (!logoUrl || seen.has(logoUrl)) continue;
        // Never send a remote logo URL to Image. Holdings already fills the raster cache.
        const src = sanitizeTrustedRendererImageSrc(logoUrl) || getCachedAvatarDataUrlSync(logoUrl);
        if (!src) continue;
        seen.add(logoUrl);
        const cache = samples.current;
        const task = cache.get(src) ?? sample(src);
        cache.set(src, task);
        if (cache.size > 16) cache.delete(cache.keys().next().value!);
        void task
          .then((color) => {
            if (!cancelled && color)
              setColors((prev) => {
                if (prev.get(logoUrl) === color) return prev;
                const next = new Map(prev);
                if (next.size >= 24) next.delete(next.keys().next().value!);
                return next.set(logoUrl, color);
              });
          })
          .catch(() => undefined);
      }
    }
    const unsubscribe = subscribeAvatarCache(update);
    update();
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [shares]);
  return colors;
}
