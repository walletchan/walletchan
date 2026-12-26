// Use inverted for CTA strips and elevated for the address pill, which
// needs extra contrast against Midnight’s base surface.

import { useTheme } from "./ThemeProvider";

export type StripVariant = "inverted" | "elevated";

export interface StripTokens {
  /** Background token for the strip itself */
  bg: string;
  /** Foreground (text/icon) token that reads on top of `bg` */
  fg: string;
  /** Border token — `"transparent"` when the strip has no visible edge. */
  border: string;
}

export function useStripTokens(variant: StripVariant = "inverted"): StripTokens {
  const { tokens } = useTheme();
  const isDarkTheme = tokens.colorMode === "dark";

  if (variant === "elevated" && isDarkTheme) {
    return {
      bg: "surface.raised",
      fg: "fg.primary",
      border: "border.default",
    };
  }

  return {
    bg: isDarkTheme ? "surface.sunken" : "fg.primary",
    fg: isDarkTheme ? "fg.primary" : "fg.inverse",
    border: "transparent",
  };
}
