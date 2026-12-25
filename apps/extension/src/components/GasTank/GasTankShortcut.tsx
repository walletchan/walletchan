import { Button, HStack, Icon, Tooltip } from "@chakra-ui/react";

export function GasTankShortcut({ hidden, balance, onOpen }: { hidden: boolean; balance?: string; onOpen: () => void }) {
  return (
    <Tooltip label="Gas Tank" placement="bottom" hasArrow={false}>
      <Button
        aria-label={!balance || hidden ? "Gas Tank" : `Gas Tank, ${balance}`}
        variant="unstyled"
        display="flex"
        h="44px"
        minW="44px"
        mr={1}
        borderRadius="full"
        onClick={onOpen}
        sx={{
          "&:hover > span": { bg: "color-mix(in srgb, currentColor 10%, transparent)", color: "fg.primary" },
          "@media (max-width: 339px)": { mr: 0, "& > span": { px: 2, fontSize: "xs" } },
        }}
      >
        <HStack
          as="span"
          spacing="6px"
          pl="10px"
          pr="11px"
          h="30px"
          borderRadius="full"
          bg="color-mix(in srgb, currentColor 7%, transparent)"
          color="fg.secondary"
          fontSize="13px"
          lineHeight="16px"
          fontWeight="medium"
        >
          <Icon boxSize="14px" viewBox="0 0 16 16" aria-hidden="true">
            <path fill="currentColor" fillRule="evenodd" d="M2 2.5A1.5 1.5 0 0 1 3.5 1h5A1.5 1.5 0 0 1 10 2.5v4h.5A2.5 2.5 0 0 1 13 9v2a.75.75 0 0 0 1.5 0V7h-.75A1.75 1.75 0 0 1 12 5.25V4l-1-1 1-1 3.55 3.55A1.5 1.5 0 0 1 16 6.6V11a2.25 2.25 0 1 1-4.5 0V9a1 1 0 0 0-1-1H10v5.5h1V15H1v-1.5h1zM3.5 3v3.5h5V3z" />
          </Icon>
          {balance && <span style={{ maxWidth: "9ch", overflow: "hidden", textOverflow: "ellipsis" }}>{hidden ? "**.**" : balance}</span>}
        </HStack>
      </Button>
    </Tooltip>
  );
}
