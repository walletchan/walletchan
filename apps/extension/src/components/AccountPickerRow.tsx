import { forwardRef, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Badge, Box, Flex, HStack, Text, Tooltip } from "@chakra-ui/react";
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
  compact?: boolean;
  isDisabled?: boolean;
  statusLabel?: string;
  actions?: ReactNode;
  leadingAction?: ReactNode;
  isDragging?: boolean;
  style?: CSSProperties;
  onSelect: () => void;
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
      compact = false,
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
    const inlineActions = compact ? !!leadingAction : hasSecondaryIdentity || account.compromised;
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
    }, [displayName, hasSecondaryIdentity, account.compromised, compact]);

    const rowActions = actions && (
      <ListItemActions
        position="relative"
        ms={compact && inlineActions ? "auto" : undefined}
        h={compact && inlineActions ? 4 : undefined}
        pointerEvents="auto"
        sx={{ "&& > *:hover": { color: "accent.highlight", bg: "surface.raisedHover" } }}
      >
        {actions}
      </ListItemActions>
    );

    const selected = !multiple && isSelected && <CheckIcon boxSize={3} color="accent.secondary" flexShrink={0} />;
    const badge = account.compromised && (
      <Badge variant="warning" rounded="full" textTransform="none"
        fontSize={compact ? { base: "2xs", sm: "xs" } : "xs"} flexShrink={0}>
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
      <Tooltip label={displayName} isDisabled={!isNameTruncated} hasArrow placement="top" openDelay={200}>
        <ListItemTitle
          ref={titleRef}
          minW={0}
          noOfLines={1}
          position="relative"
          pointerEvents="auto"
          onClick={isDisabled ? undefined : onSelect}
        >
          {displayName}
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
        <Flex minW={0} flex={1} minH="64px" px={3} py={2.5} gap={3} align="center" position="relative"
          sx={{ "@media (max-width: 340px)": { px: 2, gap: 2 } }}>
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
            <AccountAvatar account={account} ensAvatar={ensAvatar} size={36} />
          </ListItemMedia>
          <ListItemContent pointerEvents="none">
            {compact ? (
              <>
                <HStack minW={0} spacing={1.5}>
                  {title}
                  {hasSecondaryIdentity && badge}
                  {selected}
                  {inlineActions && !hasSecondaryIdentity && rowActions}
                </HStack>
                <HStack spacing={1} minW={0} fontSize="xs" color="fg.secondary">
                  {hasSecondaryIdentity ? (
                    <>
                      {secondaryName && (
                        <Text as="span" fontFamily="mono" isTruncated
                          display={inlineActions ? { base: "none", sm: "inline" } : undefined}>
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
                  {inlineActions && hasSecondaryIdentity && rowActions}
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
