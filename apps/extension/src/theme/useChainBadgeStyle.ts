// Keep dark-on-transparent chain icons legible on Midnight with a light chip.
// Unknown and custom chains use neutral tokens instead of a guessed brand.

import { useTheme } from "./ThemeProvider";
import { DEFAULT_CHAIN_CONFIG } from "@/constants/chainRegistry";
import { isDarkThemeId } from "./tokens";

export interface ChainBadgeStyle {
  /** Badge/pill background */
  bg: string;
  /** Badge text + icon color */
  fg: string;
  /** Badge border color */
  border: string;
}

/**
 * Resolve chain badge colors for the active theme.
 *
 * @param brandBg - The chain's registry `bg` value (low-alpha rgba tint)
 * @param brandFg - The chain's registry `text` value (saturated brand color)
 * @param isCustom - Whether this is a user-added custom chain (no brand colors)
 */
/**
 * Pure resolver — same logic as the hook, but takes `themeId` as an argument
 * so it can be called inside render loops (where a hook can't be invoked
 * per-row). Use this when iterating over many chains in the same component.
 */
export function resolveChainBadgeStyle(
  themeId: string,
  brandBg: string,
  brandFg: string,
  isCustom = false,
): ChainBadgeStyle {
  const isDarkTheme = isDarkThemeId(themeId);

  // Chains not in CHAIN_REGISTRY fall back to DEFAULT_CHAIN_CONFIG, whose
  // sentinel white-on-white values would render the badge unreadable in
  // Midnight (brand fg #FAFAFA on a whiteAlpha.900 chip). Treat them the same
  // as user-added custom chains so they pick up neutral surface tokens.
  const isUnknownChain =
    brandBg === DEFAULT_CHAIN_CONFIG.bg && brandFg === DEFAULT_CHAIN_CONFIG.text;

  if (isCustom || isUnknownChain) {
    return {
      bg: "surface.raised",
      fg: "fg.primary",
      border: "border.default",
    };
  }

  if (isDarkTheme) {
    return {
      bg: "whiteAlpha.900",
      fg: brandFg,
      border: brandFg,
    };
  }

  return {
    bg: brandBg,
    fg: brandFg,
    border: "border.default",
  };
}

export function useChainBadgeStyle(
  brandBg: string,
  brandFg: string,
  isCustom = false,
): ChainBadgeStyle {
  const { themeId } = useTheme();
  return resolveChainBadgeStyle(themeId, brandBg, brandFg, isCustom);
}
