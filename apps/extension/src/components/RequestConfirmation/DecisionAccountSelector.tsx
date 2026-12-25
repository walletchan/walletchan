import { ChevronDownIcon } from "@chakra-ui/icons";
import { Box, Button, HStack, Menu, MenuButton, MenuGroup, MenuItem, MenuList, Portal, Skeleton, Text } from "@chakra-ui/react";
import type { ReactNode, RefObject } from "react";
import { FromAccountDisplay } from "@/components/FromAccountDisplay";

type DecisionAccount = { id: string; address: string };

export function PayerBalance({ balance }: { balance: string | null | undefined }) {
  if (balance === undefined) {
    return <Skeleton w="64px" h="12px" flexShrink={0} aria-label="Loading balance" />;
  }
  return (
    <Text
      fontSize="xs" color="fg.secondary" whiteSpace="nowrap" flexShrink={0}
      textAlign="right" sx={{ fontVariantNumeric: "tabular-nums" }}
      title={balance === null ? "Balance unavailable" : undefined}
    >
      {balance ?? "—"}
    </Text>
  );
}

/** Shared compact identity and anchored account menu for decision footers. */
export function DecisionAccountSelector({ groups, accounts, selectedAccount, chainId, onSelect, onOpenChange, menuContainerRef, showSingleAccountMenu, label, disabled, renderBadge, placement = "top-end" }: {
  groups?: { label: string; accounts: DecisionAccount[]; marker?: ReactNode }[];
  accounts: readonly DecisionAccount[]; selectedAccount: DecisionAccount | null; chainId: number;
  onSelect: (id: string) => void; label: string; disabled?: boolean;
  onOpenChange?: (open: boolean) => void;
  menuContainerRef?: RefObject<HTMLElement | null>;
  showSingleAccountMenu?: boolean;
  placement?: "top-end" | "bottom-end";
  renderBadge?: (account: DecisionAccount) => ReactNode;
}) {
  if (!showSingleAccountMenu && selectedAccount && accounts.length === 1) return <FromAccountDisplay chainId={chainId} address={selectedAccount.address} />;
  const row = (account: DecisionAccount, marker?: ReactNode) => (
    <MenuItem key={account.id} minH="48px" onClick={() => onSelect(account.id)}
      aria-current={account.id === selectedAccount?.id ? "true" : undefined}>
      <HStack w="full" minW={0} justify="space-between" spacing={3}>
        {marker}
        <Box flex={1} minW={0} overflow="hidden"><FromAccountDisplay chainId={chainId} address={account.address} /></Box>{renderBadge?.(account)}
      </HStack>
    </MenuItem>
  );
  return <Menu placement={placement} isLazy autoSelect={false}
    onOpen={() => onOpenChange?.(true)} onClose={() => onOpenChange?.(false)}>
    {({ isOpen, onClose }) => <>
      <MenuButton as={Button} variant="ghost" size="sm" minH="36px" h="auto" maxW="230px" minW={0} px={2}
        onKeyDown={event => {
          // Focus stays on the trigger until the menu finishes opening.
          if (menuContainerRef && isOpen && event.key === "Escape") {
            event.stopPropagation();
            onClose();
          }
        }}
        rightIcon={<ChevronDownIcon boxSize={4} />} _hover={{ bg: "surface.raisedHover" }} isDisabled={disabled || !accounts.length} aria-label={label}>
        {selectedAccount ? <FromAccountDisplay chainId={chainId} address={selectedAccount.address} /> : "Choose account"}
      </MenuButton>
      <Portal containerRef={menuContainerRef}><MenuList minW="260px" maxW="calc(100vw - 32px)" maxH="320px" overflowY="auto" overscrollBehavior="contain">
        {groups ? groups.map(group => <MenuGroup key={group.label} title={group.label} color="fg.secondary" fontSize="xs">
          {group.accounts.map(account => row(account, group.marker))}
        </MenuGroup>) : accounts.map(account => row(account))}
      </MenuList></Portal>
    </>}
  </Menu>;
}
