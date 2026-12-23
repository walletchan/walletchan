import type { MouseEvent } from "react";
import { Box, Icon } from "@chakra-ui/react";

interface NetworkPinProps {
  name: string;
  pinned: boolean;
  onToggle: () => void;
}

export function NetworkPin({ name, pinned, onToggle }: NetworkPinProps) {
  const label = `${pinned ? "Unpin" : "Pin"} ${name}`;
  return (
    <Box
      as="button"
      type="button"
      aria-label={label}
      title={label}
      position="absolute"
      right={0}
      top={0}
      bottom={0}
      w="44px"
      zIndex={1}
      display="grid"
      placeItems="center"
      color={pinned ? "accent.highlight" : "fg.muted"}
      opacity={pinned ? 1 : 0}
      transition="opacity 120ms, color 120ms"
      _groupHover={{ opacity: 1 }}
      _groupFocusWithin={{ opacity: 1 }}
      _hover={{ color: pinned ? "accent.highlight" : "fg.primary" }}
      _focusVisible={{ opacity: 1, outline: "2px solid", outlineColor: "border.focus", outlineOffset: "-3px" }}
      sx={{ "@media (hover: none)": { opacity: 1 } }}
      onClick={(event: MouseEvent<HTMLButtonElement>) => {
        event.preventDefault();
        event.stopPropagation();
        onToggle();
      }}
    >
      <Icon
        boxSize="18px" viewBox="0 0 24 24" aria-hidden="true"
        fill={pinned ? "currentColor" : "none"} stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
      >
        <path d="M12 16v6M7 3h10v2l-1.5 1v5L19 14v1H5v-1l3.5-3V6L7 5z" transform="rotate(40 12 12)" />
      </Icon>
    </Box>
  );
}
