import type { ReactNode } from "react";
import { Box } from "@chakra-ui/react";

/** Keep unchecked choices visible against both the page and raised rows. */
export function RescueFields({ busy, children }: { busy: boolean; children: ReactNode }) {
  return (
    <Box
      as="fieldset"
      disabled={busy}
      minW={0}
      border={0}
      p={0}
      sx={{
        "& .chakra-checkbox__control:not([data-checked]):not([data-indeterminate])": {
          borderColor: "fg.secondary",
        },
        "& .chakra-checkbox__control[data-focus-visible]": {
          outline: "2px solid",
          outlineColor: "border.focus",
          outlineOffset: "2px",
        },
      }}
    >
      {children}
    </Box>
  );
}
