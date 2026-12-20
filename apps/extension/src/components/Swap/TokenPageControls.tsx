import { Button, HStack } from "@chakra-ui/react";
import type { useTokenPage } from "./useTokenPage";

export type TokenNavigation = ReturnType<typeof useTokenPage>["navigation"];

export function TokenPageControls({ previous, next, change }: TokenNavigation) {
  if (!previous && !next) return null;
  return (
    <HStack py={3} justify="center">
      {([-1, 1] as const).map((direction) => (
        <Button
          key={direction}
          type="button"
          variant="ghost"
          size="sm"
          isDisabled={direction === -1 ? !previous : !next}
          onClick={(event) => {
            event.currentTarget.closest("[data-screen-scroll-owner]")?.scrollTo(0, 0);
            change(direction);
          }}
        >
          {direction === -1 ? "Previous" : "Next"} tokens
        </Button>
      ))}
    </HStack>
  );
}
