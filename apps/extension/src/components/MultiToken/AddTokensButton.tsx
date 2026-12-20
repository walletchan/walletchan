import { Button } from "@chakra-ui/react";
import { AddIcon } from "@chakra-ui/icons";

export function AddTokensButton({ onClick }: { onClick?: () => void }) {
  if (!onClick) return null;
  return (
    <Button type="button" variant="ghost" size="xs" minH="32px" flexShrink={0}
      px={1.5} color="accent.secondary" leftIcon={<AddIcon boxSize="10px" />} onClick={onClick}>
      Add tokens
    </Button>
  );
}
