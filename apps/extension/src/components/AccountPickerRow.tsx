import { forwardRef, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Badge, Box, Flex, HStack, Text, Tooltip } from "@chakra-ui/react";
import { EyeIcon, HardwareWalletIcon, KeyIcon, RobotIcon, SafeIcon, SeedIcon } from "./shared/AccountTypeIcons";
import WalletConnectLogoIcon from "./WalletConnectLogoIcon";
import { CheckIcon } from "@chakra-ui/icons";
import type { Account } from "@/chrome/types";
import { truncateAddress } from "@/lib/addressUtils";
import MiddleTruncatedAddress from "./MiddleTruncatedAddress";
import { AccountAvatar } from "@/components/AccountIdentity";
import {
  ListItem,
  ListItemActions,
  ListItemContent,
  ListItemDescription,
  ListItemMedia,
  ListItemTitle,
} from "@/components/ui";

interface AccountPickerRowProps {
  account: Account;
  displayName: string;
  ensAvatar: string | null;
  secondaryIdentity: string;
  walletTypeLabel: string;
  isSelected: boolean;
  multiple?: boolean;
  layout?: "compact" | "switcher";
  seedName?: string;
  isDisabled?: boolean;
  statusLabel?: string;
  actions?: ReactNode;
  leadingAction?: ReactNode;
  isDragging?: boolean;
  style?: CSSProperties;
  onSelect: () => void;
}

// Branded avatars already identify their wallet unless replaced by an ENS image.
// Bunker keeps its chain mark in the same corner.
function accountMark(type: Account["type"], hasAvatar: boolean) {
  switch (type) {
    case "impersonator": return EyeIcon;
    case "privateKey": return KeyIcon;
    case "seedPhrase": return SeedIcon;
    case "walletConnect": return WalletConnectLogoIcon;
    case "safeBunker": return null;
    case "safe": return hasAvatar ? SafeIcon : null;
    case "bankr": return hasAvatar ? RobotIcon : null;
    default: return hasAvatar ? HardwareWalletIcon : null;
  }
}

/** Shared account-choice row used by the wallet and connection pickers. */
export const AccountPickerRow = forwardRef<HTMLElement, AccountPickerRowProps>(
  function AccountPickerRow(
    {
      account,
      displayName,
      ensAvatar,
      secondaryIdentity,
      walletTypeLabel,
      isSelected,
      multiple,
      layout,
      seedName,
      isDisabled = false,
      statusLabel,
      actions,
      leadingAction,
      isDragging = false,
      style,
      onSelect,
    },
    ref,
  ) {
    const hasSecondaryIdentity = secondaryIdentity.toLowerCase() !== displayName.toLowerCase();
    const switcher = layout === "switcher";
    const compact = layout === "compact";
    const inlineActions = switcher || (!compact && (hasSecondaryIdentity || !!account.compromised));
    const Mark = switcher ? accountMark(account.type, !!ensAvatar) : null;
    const name = switcher && !hasSecondaryIdentity ? walletTypeLabel : displayName;
    const shortAddress = truncateAddress(account.address);
    const secondaryName = secondaryIdentity.replace(shortAddress, "").trim();
    const titleRef = useRef<HTMLElement>(null);
    const [isNameTruncated, setIsNameTruncated] = useState(false);
    useLayoutEffect(() => {
      const title = titleRef.current;
      if (!title) return;
      const measure = () => setIsNameTruncated(
        title.scrollWidth > title.clientWidth || title.scrollHeight > title.clientHeight,
      );
      measure();
      const observer = new ResizeObserver(measure);
      observer.observe(title);
      document.fonts.addEventListener("loadingdone", measure);
      return () => {
        observer.disconnect();
        document.fonts.removeEventListener("loadingdone", measure);
      };
    }, [name, hasSecondaryIdentity, account.compromised, layout]);

    const rowActions = actions && (
      <ListItemActions
        position="relative"
        h={switcher ? "20px" : undefined}
        pointerEvents="auto"
        sx={{ "&& > *:hover": { color: "accent.highlight", bg: "surface.raisedHover" } }}
      >
        {actions}
      </ListItemActions>
    );

    const selected = !multiple && isSelected && <CheckIcon boxSize={3} color="accent.secondary" flexShrink={0} />;
    const badge = account.compromised && (
      <Badge variant="warning" rounded="full" textTransform="none" borderWidth={switcher ? 0 : undefined}
        fontSize={switcher ? "2xs" : compact ? { base: "2xs", sm: "xs" } : "xs"} flexShrink={0}>
        Compromised
      </Badge>
    );
    const walletType = (
      <HStack spacing={1.5} minW={0}>
        <Text as="span" color="fg.muted" fontSize="xs" lineHeight="1.4" overflowWrap="anywhere" isTruncated={compact}>
          {statusLabel || walletTypeLabel}
        </Text>
        {!compact && selected}
      </HStack>
    );
    const title = (
      <Tooltip label={name} isDisabled={!isNameTruncated} hasArrow placement="top" openDelay={200}>
        <ListItemTitle
          ref={titleRef}
          minW={0}
          noOfLines={1}
          position="relative"
          pointerEvents="auto"
          onClick={isDisabled ? undefined : onSelect}
        >
          {name}
        </ListItemTitle>
      </Tooltip>
    );

    return (
      <ListItem
        ref={ref}
        data-identity-address={account.address.toLowerCase()}
        px={0}
        py={0}
        gap={0}
        isSelected={isSelected}
        isDisabled={isDisabled}
        data-dragging={isDragging ? "" : undefined}
        style={style}
        zIndex={isDragging ? 2 : 0}
        bg={isDragging || isSelected ? "surface.raisedHover" : undefined}
        boxShadow={isDragging ? "0 8px 20px rgba(0, 0, 0, 0.28)" : undefined}
        transitionProperty="background-color, box-shadow"
        transitionDuration="fast"
        _hover={
          isSelected || isDisabled ? undefined : { bg: "surface.raisedHover" }
        }
      >
        {leadingAction}
        <Flex minW={0} flex={1} minH={switcher ? "56px" : "64px"} px={3} py={switcher ? 1.5 : 2.5} gap={3} align="center" position="relative"
          sx={{ "@media (max-width: 340px)": switcher && leadingAction ? { pl: 0, pr: 2 } : { px: 2, gap: 2 } }}>
          <Box
            as="button"
            type="button"
            position="absolute"
            inset={0}
            w="full"
            h="full"
            aria-label={`${displayName} ${hasSecondaryIdentity ? secondaryIdentity : ""} ${statusLabel || walletTypeLabel}${account.compromised ? " Compromised" : ""}`.trim()}
            role={multiple ? "checkbox" : undefined}
            aria-checked={multiple ? isSelected : undefined}
            disabled={isDisabled}
            _focus={{ outline: "none" }}
            _focusVisible={{ boxShadow: "inset 0 0 0 2px var(--chakra-colors-border-focus)" }}
            _disabled={{ cursor: "wait", opacity: 0.6 }}
            onClick={onSelect}
          />
          {multiple && (
            <Flex aria-hidden pointerEvents="none" flexShrink={0} boxSize={4} align="center" justify="center"
              rounded="sm" borderWidth="1px" borderColor={isSelected ? "accent.highlight" : "fg.muted"}
              bg={isSelected ? "accent.highlight" : "transparent"}>
              {isSelected && <CheckIcon boxSize={2.5} color="accentFg.highlight" />}
            </Flex>
          )}
          <ListItemMedia pointerEvents="none">
            {switcher ? (
              <Tooltip label={walletTypeLabel} placement="top" hasArrow openDelay={200}>
                <Box position="relative" pointerEvents="auto"
                  cursor="pointer" onClick={isDisabled ? undefined : onSelect}>
                  <AccountAvatar account={account} ensAvatar={ensAvatar} size={32} />
                  {Mark && (
                    <Flex position="absolute" right="-3px" bottom="-3px" boxSize="18px" rounded="full"
                      bg="surface.base" align="center" justify="center"
                      color={account.type === "impersonator" ? "accent.secondary" : account.type === "seedPhrase" ? "status.warning.emphasis" : "fg.primary"}>
                      <Mark boxSize="14px" aria-hidden />
                    </Flex>
                  )}
                </Box>
              </Tooltip>
            ) : <AccountAvatar account={account} ensAvatar={ensAvatar} size={36} />}
          </ListItemMedia>
          <ListItemContent pointerEvents="none">
            {switcher ? (
              <>
                <HStack minW={0} spacing={1.5}>
                  {title}
                  {selected}
                  {badge}
                  {seedName && hasSecondaryIdentity && !account.compromised && (
                    <HStack as="span" ml="auto" maxW="46%" minW={0} flexShrink={0} spacing={1}
                      bg="surface.base" color="fg.secondary" px={1.5} rounded="md" fontSize="11px" lineHeight="18px"
                      title={walletTypeLabel} pointerEvents="auto" position="relative" cursor="pointer" onClick={isDisabled ? undefined : onSelect}>
                      <Text as="span" isTruncated>{seedName}</Text>
                      {account.type === "seedPhrase" && <Text as="span" flexShrink={0}>· {account.derivationIndex + 1}</Text>}
                    </HStack>
                  )}
                </HStack>
                <HStack minW={0} spacing={1.5} color="fg.secondary">
                  <MiddleTruncatedAddress address={account.address} fontSize="xs" />
                  {rowActions}
                </HStack>
              </>
            ) : compact ? (
              <>
                <HStack minW={0} spacing={1.5}>
                  {title}
                  {hasSecondaryIdentity && badge}
                  {selected}
                </HStack>
                <HStack spacing={1} minW={0} fontSize="xs" color="fg.secondary">
                  {hasSecondaryIdentity ? (
                    <>
                      {secondaryName && (
                        <Text as="span" fontFamily="mono" isTruncated>
                          {secondaryName}
                        </Text>
                      )}
                      <Text as="span" fontFamily="mono" flexShrink={0}>{shortAddress}</Text>
                      <HStack spacing={1} minW={0} display={{ base: "none", sm: "flex" }} color="fg.muted">
                        <Text as="span">·</Text>
                        {walletType}
                      </HStack>
                    </>
                  ) : (
                    <>{walletType}{badge}</>
                  )}
                </HStack>
              </>
            ) : (
              <>
                {(hasSecondaryIdentity || !account.compromised) && title}
                <HStack spacing={2} minW={0} justify="space-between">
                  <Box minW={0} flex={1}>
                    {inlineActions && secondaryIdentity === shortAddress ? (
                      <Box color={hasSecondaryIdentity ? "fg.secondary" : "fg.primary"}>
                        <MiddleTruncatedAddress address={account.address} />
                      </Box>
                    ) : hasSecondaryIdentity && (
                      <ListItemDescription display="block" fontFamily="mono" noOfLines={1}>
                        {secondaryIdentity}
                      </ListItemDescription>
                    )}
                    {!account.compromised && walletType}
                  </Box>
                  {inlineActions && rowActions}
                </HStack>
                {account.compromised && (
                  <HStack spacing={1} minW={0} justify="space-between">
                    {walletType}
                    {badge}
                  </HStack>
                )}
              </>
            )}
          </ListItemContent>
          {!inlineActions && rowActions}
        </Flex>
      </ListItem>
    );
  },
);
