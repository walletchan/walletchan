import { Button } from "@chakra-ui/react";
import { AddIcon } from "@chakra-ui/icons";

interface AddTokensButtonProps {
  label: "Multiple" | "Send multiple" | "Swap multiple";
  onClick?: () => void;
  size?: "xs" | "sm";
}

export function AddTokensButton({ label, onClick, size = "xs" }: AddTokensButtonProps) {
  if (!onClick) return null;
  return (
    <Button type="button" variant="ghost" size={size} h="32px" minH="32px" flexShrink={0}
      px={1.5} color="accent.secondary" leftIcon={<AddIcon boxSize="10px" />} onClick={onClick}>
      {label}
    </Button>
  );
}
