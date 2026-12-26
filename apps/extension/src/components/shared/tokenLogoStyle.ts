import { INERT_IMAGE_SRC } from "@/hooks/useCachedAvatarSrc";

// Inset only the backing so white cannot bleed through antialiased logo edges.
// Keep the cache's temporary pixel invisible until real bytes arrive.
export const tokenLogoStyle = {
  borderRadius: "full",
  backgroundImage: "radial-gradient(circle closest-side, white calc(100% - 1.5px), transparent calc(100% - 1px))",
  [`&[src="${INERT_IMAGE_SRC}"]`]: { backgroundImage: "none" },
} as const;
