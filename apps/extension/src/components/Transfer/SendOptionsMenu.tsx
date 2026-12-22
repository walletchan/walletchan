import { IconButton, Menu, MenuButton, MenuItem, MenuList, Portal } from "@chakra-ui/react";
import { OverflowMenuIcon } from "@/components/ui";
import type { CalldataMode } from "./hooks/useTransferPreparation";

interface SendOptionsMenuProps {
  mode: CalldataMode | null;
  canDeploy: boolean;
  isDisabled: boolean;
  onSelect: (mode: CalldataMode) => void;
}

export function SendOptionsMenu({ mode, canDeploy, isDisabled, onSelect }: SendOptionsMenuProps) {
  const deploying = mode === "deployment";
  return (
    <Menu placement="bottom-end" gutter={4} isLazy>
      <MenuButton
        as={IconButton}
        aria-label="Send options"
        icon={<OverflowMenuIcon boxSize={5} transform="rotate(90deg)" />}
        variant="ghost"
        size="sm"
        boxSize="36px"
        color="fg.secondary"
        isDisabled={isDisabled}
        _hover={{ bg: "surface.raisedHover", color: "fg.primary" }}
        _expanded={{ bg: "surface.raisedHover", color: "fg.primary" }}
      />
      <Portal>
        <MenuList minW="196px" p={1} fontSize="sm">
          <MenuItem mx={0} minH="40px" onClick={() => onSelect(deploying ? "deployment" : "data")}>
            {deploying ? "Edit bytecode" : mode ? "Edit transaction data" : "Add transaction data"}
          </MenuItem>
          {canDeploy && (
            <MenuItem mx={0} minH="40px" onClick={() => onSelect(deploying ? "data" : "deployment")}>
              {deploying ? "Switch to transfer" : "Deploy contract"}
            </MenuItem>
          )}
        </MenuList>
      </Portal>
    </Menu>
  );
}
