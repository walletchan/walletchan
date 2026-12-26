import type { ThemeTokens } from "../tokens";

export function buildBadge(t: ThemeTokens) {
  const statusBadge = (status: "success" | "warning" | "error" | "info") => ({
    bg: `status.${status}.bg`,
    color: `status.${status}.fg`,
    border: t.borders.thin,
    borderColor: `status.${status}.border`,
  });
  const accentBadge = (accent: "highlight" | "primary" | "secondary") => ({
    bg: `accent.${accent}`,
    color: `accentFg.${accent}`,
    border: t.borders.thin,
    borderColor: "border.default",
  });
  return {
    baseStyle: {
      borderRadius: t.radii.badge,
      fontWeight: t.colorMode === "dark" ? 600 : 700,
      textTransform: t.labelStyle.transform,
      letterSpacing: t.labelStyle.tracking,
    },
    variants: {
      success: statusBadge("success"),
      warning: statusBadge("warning"),
      error: statusBadge("error"),
      info: statusBadge("info"),
      highlight: accentBadge("highlight"),
      danger: accentBadge("primary"),
      // Color aliases for older callers.
      blue: accentBadge("secondary"),
      red: accentBadge("primary"),
      yellow: accentBadge("highlight"),
    },
  };
}

export function buildAlert(t: ThemeTokens) {
  type AlertStatus = "info" | "warning" | "error" | "success";

  return {
    variants: {
      subtle: (props: { status: string }) => {
        const status = (props.status || "info") as AlertStatus;
        const statusToken = t.colors.status[status] ?? t.colors.status.info;
        return {
          container: {
            bg: statusToken.bg,
            border: t.borders.thin,
            borderColor: statusToken.border,
            borderRadius: t.radii.input,
          },
          icon: {
            color: statusToken.fg,
          },
          title: {
            color: statusToken.fg,
            fontWeight: t.colorMode === "dark" ? 600 : 700,
          },
          description: {
            color: statusToken.fg,
          },
        };
      },
    },
    defaultProps: {
      variant: "subtle",
    },
  };
}

export function buildSpinner() {
  return {
    baseStyle: {
      color: "accent.primary",
    },
  };
}
