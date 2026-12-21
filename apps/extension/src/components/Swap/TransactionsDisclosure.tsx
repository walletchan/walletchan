import { useRef, useState, type ReactNode } from "react";
import { Button, Collapse, Text, VStack, usePrefersReducedMotion } from "@chakra-ui/react";
import { ChevronDownIcon } from "@chakra-ui/icons";

export function TransactionsDisclosure({ isBatched, unmountOnExit = false, autoScrollOnOpen, children }: {
  isBatched: boolean;
  unmountOnExit?: boolean;
  autoScrollOnOpen?: boolean;
  children: ReactNode;
}) {
  const [transactionsExpanded, setTransactionsExpanded] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const prefersReducedMotion = usePrefersReducedMotion();
  return (
    <VStack ref={container} spacing={1.5} align="stretch">
      <Button
        type="button"
        variant="unstyled"
        display="flex"
        w="full"
        minH="44px"
        px={1}
        gap={2}
        onClick={() => setTransactionsExpanded((expanded) => !expanded)}
        aria-expanded={transactionsExpanded}
        aria-controls="swap-transactions"
        borderRadius="md"
        fontWeight="inherit"
        textTransform="none"
        textAlign="left"
        _hover={{ bg: "surface.raisedHover" }}
      >
        <Text fontSize="xs" fontWeight="600" color="text.secondary" flex={1}>
          Transactions{isBatched ? " (batched)" : ""}
        </Text>
        <ChevronDownIcon
          boxSize={4}
          color="text.secondary"
          transform={transactionsExpanded ? "rotate(180deg)" : "rotate(0deg)"}
          transition={prefersReducedMotion ? "none" : "transform 150ms cubic-bezier(0.23, 1, 0.32, 1)"}
          aria-hidden
        />
      </Button>
      <Collapse
        id="swap-transactions"
        in={transactionsExpanded}
        unmountOnExit={unmountOnExit}
        animateOpacity={!prefersReducedMotion}
        onAnimationComplete={(state) => {
          if (autoScrollOnOpen && state === "enter" && transactionsExpanded) {
            container.current?.scrollIntoView({ block: "start", behavior: prefersReducedMotion ? "auto" : "smooth" });
          }
        }}
      >
        {children}
      </Collapse>
    </VStack>
  );
}
