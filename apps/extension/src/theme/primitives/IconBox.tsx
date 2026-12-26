// The active theme controls the resting shadow. Override bg for accent chips.

import { forwardRef } from "react";
import { Box, type BoxProps } from "@chakra-ui/react";
import { useTheme } from "../ThemeProvider";

export interface IconBoxProps extends BoxProps {
  /** Square dimension (Chakra size token or raw CSS, e.g. "32px") */
  size?: BoxProps["boxSize"];
  /** Suppress the drop shadow — useful for nested icon containers */
  noShadow?: boolean;
}

export const IconBox = forwardRef<HTMLDivElement, IconBoxProps>(
  function IconBox(
    { size = "32px", noShadow = false, bg = "surface.raised", children, ...rest },
    ref,
  ) {
    const { tokens } = useTheme();
    const isDarkTheme = tokens.colorMode === "dark";

    return (
      <Box
        ref={ref}
        boxSize={size}
        bg={bg}
        border={tokens.borders.thin}
        borderColor={isDarkTheme ? "border.subtle" : "border.default"}
        borderRadius={tokens.radii.badge}
        boxShadow={noShadow ? "none" : tokens.shadows.card}
        display="flex"
        alignItems="center"
        justifyContent="center"
        flexShrink={0}
        {...rest}
      >
        {children}
      </Box>
    );
  },
);
