import { Box } from "@chakra-ui/react";
import type { ReactNode } from "react";
import { ScreenBody } from "@/components/ui";

// Keep the scroll owner tab-wide and account for ScreenBody's two 1rem gutters.
export function BundleBody({ children }: { children: ReactNode }) {
  return (
    <ScreenBody pt={4}>
      <Box maxW="calc(640px - 2rem)" mx="auto">
        {children}
      </Box>
    </ScreenBody>
  );
}
