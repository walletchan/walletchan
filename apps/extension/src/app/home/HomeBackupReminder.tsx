import { useEffect, useState } from "react";
import { PRIVACY_PORTFOLIO_UPDATED_MESSAGE } from "@/chrome/privacy/commitments/portfolioNotification";
import { HomeBunkerRevertWarning } from "./HomeBunkerRevertWarning";
import { Box, HStack, Text } from "@chakra-ui/react";
import { ChevronRightIcon, ExternalLinkIcon, WarningTwoIcon } from "@chakra-ui/icons";
import type { Account, SafeBunkerAccount, SeedPhraseAccount } from "@/chrome/types";
import { useSeedBackupState } from "@/components/SeedBackup/useSeedBackupState";

export function HomeBackupReminder({ accounts, onBackup, onBackupGroup }: {
  accounts: Account[];
  onBackup: (account: SeedPhraseAccount | SafeBunkerAccount) => void;
  onBackupGroup: (seedGroupId: string) => void;
}) {
  const { groups, error } = useSeedBackupState();
  const account = accounts.find((candidate): candidate is SeedPhraseAccount | SafeBunkerAccount =>
    (candidate.type === "safeBunker" || candidate.type === "seedPhrase") && groups.some((group) => group.id === candidate.seedGroupId && group.backupPending === true),
  );
  const orphan = groups.find(group => group.backupPending === true);
  if (!account && !orphan) return error ? <Text role="alert" color="status.error.emphasis" fontSize="sm">{error}. Reopen the wallet to retry.</Text> : null;
  return <BackupBanner label="Back up your wallet" onClick={() => account ? onBackup(account) : orphan && onBackupGroup(orphan.id)} />;
}

export function ShieldBackupReminder({ onBackup }: { onBackup: () => void }) {
  const [pending, setPending] = useState(false);
  useEffect(() => {
    let generation = 0;
    const refresh = () => {
      const request = ++generation;
      chrome.runtime.sendMessage({ type: "privacyNeedsBackup" }).then((response) => {
        if (request === generation && response?.success) setPending(response.pending === true);
      }).catch(() => { /* Retry on the next portfolio or storage update. */ });
    };
    const onMessage = ({ type }: { type?: string }) => {
      if (type === PRIVACY_PORTFOLIO_UPDATED_MESSAGE || type === "txHistoryUpdated") refresh();
    };
    const onChange = (changes: Record<string, unknown>, area: string) => {
      if (area === "local" && (changes.privacyRecoveryBackup || changes.privacyVault)) refresh();
    };
    chrome.runtime.onMessage.addListener(onMessage);
    chrome.storage.onChanged.addListener(onChange);
    refresh();
    return () => {
      generation++;
      chrome.runtime.onMessage.removeListener(onMessage);
      chrome.storage.onChanged.removeListener(onChange);
    };
  }, []);
  return pending ? <BackupBanner label="Back up your Shield phrase" onClick={onBackup} /> : null;
}

function BackupBanner({ label, onClick }: { label: string; onClick: () => void }) {
  return <Box as="button" type="button" w="full" textAlign="left" px={3} py={2} minH="52px"
    appearance="none" cursor="pointer" fontFamily="inherit" color="accentFg.highlight"
    bg="accent.highlight" border="1px solid" borderColor="accent.highlight" borderRadius="lg"
    _hover={{ opacity: 0.92 }} _active={{ opacity: 0.84 }}
    _focusVisible={{ outline: "2px solid", outlineColor: "border.focus", outlineOffset: "2px" }} onClick={onClick}>
    <HStack justify="space-between" spacing={3}>
      <Text fontWeight="700" fontSize="sm">{label}</Text>
      <ChevronRightIcon boxSize={4} aria-hidden="true" />
    </HStack>
  </Box>;
}

/** Home composes both account reminders; navigation stays in App. */
export function HomeAccountReminders({ account, onRotate, onRescue, isFullscreenTab, ...backupProps }: Parameters<typeof HomeBackupReminder>[0] & {
  isFullscreenTab: boolean;
  onRescue: () => void;
  account: Account | null; onRotate: (account: SafeBunkerAccount) => void;
}) {
  return <>
    {account?.compromised && (
      <HStack
        as="button"
        type="button"
        w="full"
        minH="44px"
        px={3}
        py={2}
        spacing={2}
        bg="status.warning.bg"
        color="status.warning.fg"
        borderWidth="1px"
        borderColor="status.warning.border"
        borderRadius="lg"
        fontWeight="600"
        fontSize="sm"
        cursor="pointer"
        _hover={{ opacity: 0.92 }}
        _active={{ opacity: 0.84 }}
        _focusVisible={{ outline: "2px solid", outlineColor: "border.focus", outlineOffset: "2px" }}
        onClick={onRescue}
      >
        <WarningTwoIcon aria-hidden="true" />
        <Text as="span" flex={1} textAlign="start">Compromised</Text>
        <Text as="span">Rescue funds</Text>
        {isFullscreenTab ? <ChevronRightIcon aria-hidden="true" /> : <ExternalLinkIcon aria-hidden="true" />}
      </HStack>
    )}
    <HomeBunkerRevertWarning account={account} onRotate={onRotate} />
    <HomeBackupReminder {...backupProps} />
  </>;
}
