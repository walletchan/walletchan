import { useVisibleIdentityAddresses } from "@/hooks/useVisibleIdentityAddresses";
import { useCallback, useEffect, useRef, useState } from "react";
import { Box, Button, Flex, IconButton, Text } from "@chakra-ui/react";
import { SettingsIcon, ChevronRightIcon, ExternalLinkIcon } from "@chakra-ui/icons";
import type { Account } from "@/chrome/types";
import { AccountAvatar } from "@/components/AccountIdentity";
import { AccountPickerRow } from "@/components/AccountPickerRow";
import { getDefaultAccountExplorerUrl } from "@/components/accountExplorerUtils";
import { getWalletTypeLabel } from "@/components/accountIdentityLabels";
import { CopyButton } from "@/components/CopyButton";
import { FullScreenPickerLayer } from "@/components/FullScreenPickerLayer";
import {
  FullScreenPicker,
  FullScreenPickerGroup,
  ListItem,
  ListItemContent,
  ListItemMedia,
  ListItemTitle,
  ListSurface,
} from "@/components/ui";
import { useAccountIdentityLabels } from "@/hooks/useAccountIdentityLabels";
import { useSeedGroupMap } from "@/hooks/useSeedGroupMap";
import { truncateAddress } from "@/lib/addressUtils";

interface DappConnectionAccountSelectorProps {
  accounts: Account[];
  selected: Account[];
  gear?: boolean;
  onSave: (ids: string[]) => void | Promise<void>;
  chainId?: number;
}

export default function DappConnectionAccountSelector({
  accounts,
  selected,
  gear,
  onSave,
  chainId,
}: DappConnectionAccountSelectorProps) {
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [draft, setDraft] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const account = selected[0];
  const open = () => {
    setDraft(selected.map((a) => a.id));
    setIsPickerOpen(true);
  };
  const [saveError, setSaveError] = useState<string | null>(null);
  const seedGroupMap = useSeedGroupMap(accounts);
  const accountTriggerRef = useRef<HTMLDivElement>(null);
  const gearRef = useRef<HTMLButtonElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const visibleAddresses = useVisibleIdentityAddresses(pickerRef, isPickerOpen);
  const { getDisplayName, getEnsAvatar, getSecondaryIdentity } = useAccountIdentityLabels(
    accounts,
    chainId,
    {
      resolveAddresses: [...selected.slice(0, 4).map((a) => a.address), ...visibleAddresses],
      priorityAddress: account?.address,
    },
  );

  const closePicker = useCallback((restoreFocus = true) => {
    setIsPickerOpen(false);
    setSaveError(null);
    if (restoreFocus) {
      requestAnimationFrame(() => (gearRef.current ?? accountTriggerRef.current)?.focus());
    }
  }, []);

  useEffect(() => {
    if (!isPickerOpen) return;

    const focusFrame = requestAnimationFrame(() => {
      pickerRef.current?.querySelector<HTMLElement>("[data-screen-heading]")?.focus();
    });
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!saving && event.key === "Escape") {
        event.preventDefault();
        closePicker();
      }
    };
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      cancelAnimationFrame(focusFrame);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [closePicker, isPickerOpen, saving]);

  const save = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      await onSave(draft);
      closePicker();
    } catch {
      setSaveError("Couldn’t save accounts. Try again.");
    } finally {
      setSaving(false);
    }
  };

  if (!account) return null;
  return (
    <>
      {gear ? (
        <IconButton
          ref={gearRef}
          size="xs"
          variant="ghost"
          color="fg.secondary"
          aria-label="Choose accounts"
          icon={<SettingsIcon boxSize="13px" />}
          onClick={open}
        />
      ) : (
        <ListSurface>
          <ListItem px={0} py={0} gap={0}>
            <Flex
              ref={accountTriggerRef}
              as="button"
              type="button"
              aria-haspopup="dialog"
              aria-expanded={isPickerOpen}
              minW={0}
              flex={1}
              minH="64px"
              px={3}
              py={2.5}
              gap={3}
              align="center"
              textAlign="start"
              _hover={{ bg: "surface.raisedHover" }}
              _focus={{ outline: "none" }}
              _focusVisible={{
                boxShadow: "inset 0 0 0 2px var(--chakra-colors-border-focus)",
              }}
              onClick={open}
            >
              {selected.length > 1 ? (
                <>
                  <Flex align="center">
                    {selected.slice(0, 4).map((candidate, index) => (
                      <Box
                        key={candidate.id}
                        ml={index ? "-12px" : 0}
                        rounded="full"
                        borderWidth="2px"
                        borderColor="surface.raised"
                      >
                        <AccountAvatar
                          account={candidate}
                          ensAvatar={getEnsAvatar(candidate)}
                          size={32}
                        />
                      </Box>
                    ))}
                  </Flex>
                  <ListItemContent>
                    <ListItemTitle>{selected.length} accounts</ListItemTitle>
                  </ListItemContent>
                </>
              ) : (
                <>
                  <ListItemMedia>
                    <AccountAvatar account={account} ensAvatar={getEnsAvatar(account)} size={36} />
                  </ListItemMedia>
                  <ListItemContent>
                    <ListItemTitle noOfLines={1}>{getDisplayName(account)}</ListItemTitle>
                    <Text
                      as="span"
                      color="fg.secondary"
                      fontFamily="mono"
                      fontSize="sm"
                      lineHeight="1.45"
                      noOfLines={1}
                    >
                      {truncateAddress(account.address)}
                    </Text>
                  </ListItemContent>
                </>
              )}
              <ChevronRightIcon boxSize={5} color="fg.muted" flexShrink={0} />
            </Flex>
          </ListItem>
        </ListSurface>
      )}

      {isPickerOpen && (
        <FullScreenPickerLayer>
          <FullScreenPicker
            ref={pickerRef}
            title="Choose accounts"
            role="dialog"
            aria-label="Choose accounts"
            footer={
              <Box px={4} py={3} borderTopWidth="1px" borderColor="border.subtle">
                {saveError && (
                  <Text role="alert" mb={2} color="chart.negative" fontSize="sm">
                    {saveError}
                  </Text>
                )}
                <Button
                  w="full"
                  variant="brand"
                  isLoading={saving}
                  isDisabled={!draft.length}
                  onClick={save}
                >
                  Save
                </Button>
              </Box>
            }
            onBack={() => {
              if (!saving) closePicker();
            }}
            backLabel={gear ? "Back to wallet" : "Back to connection request"}
          >
            <FullScreenPickerGroup label={null} description="Choose the accounts this site can see">
              {accounts.map((candidate) => {
                return (
                  <AccountPickerRow
                    key={candidate.id}
                    account={candidate}
                    displayName={getDisplayName(candidate)}
                    ensAvatar={getEnsAvatar(candidate)}
                    secondaryIdentity={getSecondaryIdentity(candidate)}
                    walletTypeLabel={getWalletTypeLabel(candidate, seedGroupMap)}
                    multiple
                    isSelected={draft.includes(candidate.id)}
                    isDisabled={saving}
                    onSelect={() =>
                      setDraft((ids) =>
                        ids.includes(candidate.id)
                          ? ids.filter((id) => id !== candidate.id)
                          : [...ids, candidate.id],
                      )
                    }
                    actions={
                      <>
                        <CopyButton value={candidate.address} />
                        <IconButton
                          as="a"
                          href={getDefaultAccountExplorerUrl(candidate.address)}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label="View address on Etherscan"
                          icon={<ExternalLinkIcon />}
                          size="xs"
                          variant="ghost"
                        />
                      </>
                    }
                  />
                );
              })}
            </FullScreenPickerGroup>
          </FullScreenPicker>
        </FullScreenPickerLayer>
      )}
    </>
  );
}
