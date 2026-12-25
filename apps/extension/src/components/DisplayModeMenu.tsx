import { useRef, useState } from "react";
import { Icon, IconButton, useDisclosure } from "@chakra-ui/react";
import { ChatIcon, ExternalLinkIcon, HamburgerIcon, LockIcon } from "@chakra-ui/icons";
import { ActionSheet } from "@/components/ui";
import { useThemedToast } from "@/hooks/useThemedToast";
import { getFullscreenReturnTarget, returnFromFullscreen, type FullscreenReturnTarget } from "@/app/extensionSurface";

interface DisplayModeMenuProps {
  onLock?: () => void;
  onChat?: () => void;
  sidePanelSupported: boolean;
  sidePanelMode: boolean;
  isFullscreenTab?: boolean;
  onToggleSidePanel: () => void;
  onOpenFullscreen: () => void;
}

const SidePanelIcon = () => (
  <Icon viewBox="0 0 24 24" boxSize="20px" aria-hidden="true">
    <path
      fill="currentColor"
      d="M3 3h18a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zm12 2v14h5V5h-5zM4 5v14h10V5H4z"
    />
  </Icon>
);

const FullscreenIcon = () => (
  <Icon viewBox="0 0 24 24" boxSize="20px" aria-hidden="true">
    <path
      fill="currentColor"
      d="M14 3v2h3.59l-4.3 4.29 1.42 1.42L19 6.41V10h2V3h-7zM5 17.59V14H3v7h7v-2H6.41l4.3-4.29-1.42-1.42L5 17.59z"
    />
  </Icon>
);

export default function DisplayModeMenu({
  onLock,
  onChat,
  sidePanelSupported,
  sidePanelMode,
  isFullscreenTab = false,
  onToggleSidePanel,
  onOpenFullscreen,
}: DisplayModeMenuProps) {
  const options = useDisclosure();
  const optionsButtonRef = useRef<HTMLButtonElement>(null);
  const toast = useThemedToast();
  const [target, setTarget] = useState<FullscreenReturnTarget>();
  const [switching, setSwitching] = useState(false);
  const openMenu = async () => {
    if (isFullscreenTab) {
      try {
        setTarget(await getFullscreenReturnTarget());
      } catch {
        toast({ title: "Couldn’t read the wallet display mode", status: "error" });
        if (!onLock) return;
        setTarget(undefined);
      }
    }
    options.onOpen();
  };

  const returnToWallet = async (destination: FullscreenReturnTarget) => {
    setSwitching(true);
    try {
      await returnFromFullscreen(destination);
    } catch {
      toast({ title: "Couldn’t switch wallet views", description: "Your wallet tab is still open. Try again.", status: "error" });
    } finally {
      setSwitching(false);
    }
  };

  const choices = [];
  if (onChat) {
    choices.push({ id: "chat", label: "Chat with WalletChan", icon: <ChatIcon boxSize="18px" aria-hidden="true" /> });
  }
  if (isFullscreenTab && target) {
    const panel = target.mode === "panel";
    choices.push({
      id: "return",
      label: panel ? "Open in Side Panel" : "Open in Popup",
      icon: panel ? <SidePanelIcon /> : <ExternalLinkIcon aria-hidden="true" />,
    });
  } else if (!isFullscreenTab) {
    if (sidePanelSupported) {
      choices.push({
        id: "panel",
        label: sidePanelMode ? "Switch to Popup" : "Switch to Side Panel",
        icon: <SidePanelIcon />,
      });
    }
    choices.push({ id: "fullscreen", label: "Open in fullscreen tab", icon: <FullscreenIcon /> });
  }

  if (onLock) {
    choices.push({ id: "lock", label: "Lock wallet", icon: <LockIcon boxSize="18px" aria-hidden="true" /> });
  }

  return (
    <>
      <IconButton
        ref={optionsButtonRef}
        aria-label="Quick actions"
        title="Quick actions"
        size="sm"
        isDisabled={switching}
        icon={<HamburgerIcon />}
        variant="ghost"
        minW="44px"
        h="44px"
        onClick={() => void openMenu()}
      />
      <ActionSheet
        isOpen={options.isOpen}
        onClose={options.onClose}
        finalFocusRef={optionsButtonRef}
        title="Quick Actions"
        choices={choices}
        onSelect={(id) => {
          if (id === "return" && target) void returnToWallet(target);
          if (id === "lock") onLock?.();
          if (id === "chat") onChat?.();
          if (id === "panel") onToggleSidePanel();
          if (id === "fullscreen") onOpenFullscreen();
        }}
      />
    </>
  );
}
