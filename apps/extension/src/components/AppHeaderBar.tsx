import type { ReactNode } from "react";
import { Box, HStack, IconButton, Image, Tooltip } from "@chakra-ui/react";
import { ChatIcon, LockIcon, SettingsIcon } from "@chakra-ui/icons";
import BrandWordmark from "@/components/BrandWordmark";
import DisplayModeMenu from "./DisplayModeMenu";

interface AppHeaderBarProps {
  gasTank?: ReactNode;
  isAgentSession: boolean;
  canChat: boolean;
  sidePanelSupported: boolean;
  sidePanelMode: boolean;
  isFullscreenTab: boolean;
  onChat: () => void;
  onLock: () => void;
  onSettings: () => void;
  onToggleSidePanel: () => void;
  onOpenFullscreen: () => void;
}

/**
 * Compact root header. Daily trust actions stay visible; chat and display
 * controls live in one mobile action sheet instead of competing in the bar.
 */
export default function AppHeaderBar({
  gasTank,
  isAgentSession,
  canChat,
  sidePanelSupported,
  sidePanelMode,
  isFullscreenTab,
  onChat,
  onLock,
  onSettings,
  onToggleSidePanel,
  onOpenFullscreen,
}: AppHeaderBarProps) {
  const hasTank = Boolean(gasTank);
  return (
    <HStack
      as="header"
      minH="56px"
      pl={hasTank ? 3 : 4}
      pr={hasTank ? 2 : 4}
      spacing={hasTank ? "6px" : 2}
      bg="surface.raised"
      borderBottomWidth="1px"
      borderColor="border.subtle"
      flexShrink={0}
    >
      <Box position="relative" flexShrink={0}>
        <Image
          src="walletchan-icon-white-bg.png"
          alt=""
          boxSize="32px"
          borderRadius="md"
        />
        {isAgentSession && (
          <Tooltip
            label="Agent session: sensitive account actions are restricted."
            placement="bottom-start"
            hasArrow
          >
            <Box
              position="absolute"
              right="-2px"
              bottom="-2px"
              boxSize="10px"
              borderRadius="full"
              bg="status.warning.fg"
              border="2px solid"
              borderColor="surface.raised"
              aria-label="Agent session"
            />
          </Tooltip>
        )}
      </Box>
      <BrandWordmark
        as="div"
        sx={hasTank ? { "@media (max-width: 339px)": { fontSize: "16px" } } : undefined}
        flex={1}
        minW={0}
        overflow="hidden"
        textOverflow="ellipsis"
      />
      <HStack spacing={0}>
        {gasTank}
        {canChat && (
          <IconButton
            aria-label="Chat"
            title="Chat"
            icon={<ChatIcon />}
            variant="ghost"
            size="sm"
            minW="44px"
            h="44px"
            onClick={onChat}
            sx={{
              [hasTank ? "@media (max-width: 389px)" : "@media (max-width: 339px)"]: {
                display: "none",
              },
            }}
          />
        )}
        {!hasTank && (
          <IconButton
            aria-label="Lock wallet"
            title="Lock wallet"
            icon={<LockIcon />}
            variant="ghost"
            size="sm"
            minW="44px"
            h="44px"
            onClick={onLock}
          />
        )}
        <IconButton
          aria-label="Settings"
          title="Settings"
          icon={<SettingsIcon />}
          variant="ghost"
          size="sm"
          minW="44px"
          h="44px"
          onClick={onSettings}
        />
        <DisplayModeMenu
          onLock={hasTank ? onLock : undefined}
          sidePanelSupported={sidePanelSupported}
          sidePanelMode={sidePanelMode}
          isFullscreenTab={isFullscreenTab}
          onChat={canChat ? onChat : undefined}
          onToggleSidePanel={onToggleSidePanel}
          onOpenFullscreen={onOpenFullscreen}
        />
      </HStack>
    </HStack>
  );
}
