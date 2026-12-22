import { lazy, Suspense, type ComponentProps } from "react";
import { Center } from "@chakra-ui/react";
import LoadingDots from "@/components/LoadingDots";

// Single-token entry does not load the multi-network review or quote coordinator.
const Flow = lazy(() => import("./MultiTokenFlow"));

export function MultiTokenFlow(props: ComponentProps<typeof Flow>) {
  return (
    <Suspense fallback={<Center h="full"><LoadingDots /></Center>}>
      <Flow {...props} />
    </Suspense>
  );
}
