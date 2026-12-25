import { useBundleRanks } from "./Portfolio/Bundle/useBundleRanks";
import { StakeRank } from "./Staking/FeeTiers";
import { useVisibleIdentityAddresses } from "@/hooks/useVisibleIdentityAddresses";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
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

export function ConnectedAccountAvatars({ selected, getEnsAvatar, compact = false, limit = 4 }: {
  selected: Account[];
  getEnsAvatar: (account: Account) => string | null | undefined;
  compact?: boolean;
  limit?: number;
}) {
  return (
    <Flex align="center" flexShrink={0} aria-hidden="true">
      {selected.slice(0, limit).map((candidate, index) => (
        <Box
          key={candidate.id}
          data-identity-address={candidate.address}
          ml={index ? (compact ? "-9px" : "-12px") : 0}
          rounded="full"
          overflow={compact ? "hidden" : undefined}
          borderWidth="2px"
          borderColor="surface.raised"
          bg="surface.raised"
        >
          <AccountAvatar account={candidate} ensAvatar={getEnsAvatar(candidate)} size={compact ? 24 : 32} />
        </Box>
      ))}
      {selected.length > limit && (
        <Text as="span" ml={1} fontSize="xs" color="fg.secondary">+{selected.length - limit}</Text>
      )}
    </Flex>
  );
}

interface DappConnectionAccountSelectorProps {
  accounts: Account[];
  selected: Account[];
  gear?: boolean;
  bundle?: "new" | "edit";
  siteEditor?: { stale: boolean; header: ReactNode; onClose: () => void };
  onEmpty?: () => void | Promise<void>;
  onSave: (ids: string[]) => void | Promise<void>;
  chainId?: number;
}

export default function DappConnectionAccountSelector({
  accounts,
  selected,
  gear,
  bundle,
  siteEditor,
  onSave,
  onEmpty,
  chainId,
}: DappConnectionAccountSelectorProps) {
  const [isPickerOpen, setIsPickerOpen] = useState(Boolean(siteEditor) || bundle === "new");
  const [draft, setDraft] = useState<string[]>(() => isPickerOpen ? selected.map(a => a.id) : []);
  const [saving, setSaving] = useState(false);
  const { access } = useBundleRanks(bundle && isPickerOpen
    ? accounts.filter(a => draft.includes(a.id)).map(a => a.address)
    : [], true);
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
      resolveAddresses: bundle ? [] : [...selected.slice(0, 4).map((a) => a.address), ...visibleAddresses],
      priorityAddress: account?.address,
    },
  );

  const closeEditor = siteEditor?.onClose;
  const closePicker = useCallback((restoreFocus = true) => {
    if (closeEditor) return closeEditor();
    setIsPickerOpen(false);
    setSaveError(null);
    if (restoreFocus) {
      requestAnimationFrame(() => (gearRef.current ?? accountTriggerRef.current)?.focus());
    }
  }, [closeEditor]);

  useEffect(() => {
    if (!isPickerOpen) return;

    const focusFrame = requestAnimationFrame(() => {
      pickerRef.current?.querySelector<HTMLElement>("[data-screen-heading]")?.focus();
    });
    return () => cancelAnimationFrame(focusFrame);
  }, [isPickerOpen]);

  useEffect(() => {
    if (!isPickerOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!saving && event.key === "Escape") {
        event.preventDefault();
        closePicker();
      }
    };
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [closePicker, isPickerOpen, saving]);

  const save = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      if (!draft.length && onEmpty) await onEmpty();
      else await onSave(draft);
      closePicker();
    } catch {
      setSaveError("Couldn’t save accounts. Try again.");
    } finally {
      setSaving(false);
    }
  };

  if (!account && !siteEditor && !bundle) return null;

  // Use the saved order so toggling a checkbox never moves the row under the pointer.
  let pickerAccounts = accounts;
  if (isPickerOpen && !bundle) {
    const selectedIds = new Set(selected.map(a => a.id));
    pickerAccounts = [...selected, ...accounts.filter(a => !selectedIds.has(a.id))];
  }

  return (
    <>
      {siteEditor ? null : gear ? (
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
              {!account ? (
                <ListItemContent>
                  <ListItemTitle>Choose wallet accounts</ListItemTitle>
                </ListItemContent>
              ) : selected.length > 1 ? (
                <>
                  <ConnectedAccountAvatars selected={selected} getEnsAvatar={getEnsAvatar} />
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
                {siteEditor?.stale ? (
                  <Text role="alert" mb={2} color="chart.negative" fontSize="sm">
                    Access changed. Go back and reopen this site.
                  </Text>
                ) : saveError ? (
                  <Text role="alert" mb={2} color="chart.negative" fontSize="sm">
                    {saveError}
                  </Text>
                ) : !draft.length && onEmpty && (
                  <Text mb={2} color="fg.secondary" fontSize="sm">
                    {gear || siteEditor ? "Saving will disconnect this site." : "Saving will decline this connection request."}
                  </Text>
                )}
                <Button
                  w="full"
                  variant="brand"
                  isLoading={saving}
                  type="button"
                  isDisabled={(!bundle && !onEmpty && !draft.length) || siteEditor?.stale}
                  onClick={save}
                >
                  Save
                </Button>
              </Box>
            }
            onBack={() => {
              if (!saving) closePicker();
            }}
            backLabel={bundle ? "Back to bundle" : siteEditor ? "Back to connected dapps" : gear ? "Back to wallet" : "Back to connection request"}
          >
            {siteEditor?.header}
            <FullScreenPickerGroup
              label={siteEditor || bundle ? "Accounts" : null}
              trailing={(siteEditor || bundle) && <Text fontSize="sm" color="fg.secondary">{draft.length} selected</Text>}
              description={siteEditor || bundle ? undefined : "Choose the accounts this site can see"}
            >
              {pickerAccounts.map((candidate) => {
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
                    isDisabled={saving || !!siteEditor?.stale}
                    onSelect={() =>
                      setDraft((ids) =>
                        ids.includes(candidate.id)
                          ? ids.filter((id) => id !== candidate.id)
                          : [...ids, candidate.id],
                      )
                    }
                    actions={
                      <>
                        {access?.ranks[candidate.address.toLowerCase()] !== undefined && (
                          <StakeRank index={access.ranks[candidate.address.toLowerCase()]} />
                        )}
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
