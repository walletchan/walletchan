import { ChevronRightIcon } from "@chakra-ui/icons";
import {
  Box,
  Button,
  HStack,
  IconButton,
  Input,
  Image,
  Text,
  VStack,
} from "@chakra-ui/react";
import { useEffect, useId, useState, type Ref } from "react";
import { truncateAddress } from "@/lib/addressUtils";
import { ContractRecipientNotice } from "./ContractRecipientNotice";
import { isResolvableName } from "@/lib/ensUtils";
import { AddressContactAvatar } from "@/components/shared/AddressContactAvatar";
import { AccountAvatar } from "@/components/AccountIdentity";
import { LabeledAddressPopover } from "@/components/shared/LabeledAddressPopover";
import MiddleTruncatedAddress from "@/components/MiddleTruncatedAddress";
import LoadingDots from "@/components/LoadingDots";
import { BookUserIcon } from "../shared/BookUserIcon";
import { getAddress } from "viem";
import type { TransferRecipient } from "./hooks/useTransferRecipient";

interface RecipientSectionProps {
  recipientState: TransferRecipient;
  /** Multi-token review checks the pinned recipient separately on every source chain. */
  deferContractCheck?: boolean;
  explorerUrl: string;
  label?: string;
  chooserLabel?: string;
  lastRecipient?: string;
  chooserRef?: Ref<HTMLButtonElement>;
  inputRef?: Ref<HTMLInputElement>;
  compact?: boolean;
  fieldId?: string;
  multipleAction?: React.ReactNode;
  chooserPlacement?: "inline" | "field";
  hasPoisoningWarning?: boolean;
}

export function RecipientSection({
  recipientState, deferContractCheck,
  explorerUrl,
  label = "Recipient",
  chooserLabel = "Contacts",
  lastRecipient,
  chooserRef,
  inputRef,
  compact = false, fieldId, multipleAction,
  chooserPlacement = "inline",
  hasPoisoningWarning = false,
}: RecipientSectionProps) {
  const [activeSuggestion, setActiveSuggestion] = useState(0);
  const [isSuggestionsOpen, setSuggestionsOpen] = useState(false);
  const suggestionListId = useId();
  const {
    recipient,
    setRecipient,
    isResolving,
    isValid,
    networkMismatch,
    resolvedAddress,
    error,
    otherAccounts,
    recipientContacts,
    openRecipientPicker,
    isRecipientContract,
    acknowledgeContract,
    setAcknowledgeContract,
    suggestions,
    selectRecipientAddress,
  } = recipientState;
  const [editing, setEditing] = useState(false);
  const isNameInput = recipientState.isXns || isResolvableName(recipient);
  const isSend = chooserPlacement === "field";
  const showLast = isSend && lastRecipient && recipient.toLowerCase() === lastRecipient.toLowerCase();
  const fieldEnd = showLast ? "136px" : "52px";
  const destination = recipient && isValid && !isResolving && !networkMismatch ? resolvedAddress : null;
  const displayAddress = isSend && !editing && destination && recipient.toLowerCase() === destination.toLowerCase()
    ? getAddress(destination)
    : undefined;
  const inputAvatar = isNameInput && isValid && recipientState.avatar ? recipientState.cachedRecipientAvatar : null;
  const hasRecipientChoices = otherAccounts.length + recipientContacts.length > 0;
  const showSuggestions = isSuggestionsOpen && suggestions.length > 0;
  const showError = !!recipient && !recipientState.isTyping && !showSuggestions && !isResolving && !isValid && !networkMismatch;

  useEffect(() => setActiveSuggestion(0), [recipient, suggestions.length]);
  useEffect(() => {
    if (!showSuggestions) return;
    document
      .getElementById(`${suggestionListId}-${activeSuggestion}`)
      ?.scrollIntoView({ block: "nearest" });
  }, [activeSuggestion, showSuggestions, suggestionListId]);

  return (
    <Box>
      {destination && multipleAction && <HStack justify="end">{multipleAction}</HStack>}
      {!compact && (
        <HStack justify="space-between" align="center" minH={isSend ? "34px" : undefined} mb={1}>
          <HStack spacing={1} flexShrink={0}>
            <Text as="label" htmlFor="send-recipient" fontSize="sm" fontWeight="600" color="fg.secondary">
              {label}
            </Text>
            {!isSend && hasRecipientChoices && (
              <Button
                size="sm"
                variant="ghost"
                color="accent.secondary"
                h="32px"
                flexShrink={0}
                px={2}
                rightIcon={<ChevronRightIcon />}
                onClick={openRecipientPicker}
              >
                {chooserLabel}
              </Button>
            )}
          </HStack>
          {!destination && multipleAction}
          <RecipientIdentity recipientState={recipientState} explorerUrl={explorerUrl} chooserPlacement={chooserPlacement} />
        </HStack>
      )}
      <Box position="relative">
        {inputAvatar && (
          <Image
            src={inputAvatar}
            alt=""
            position="absolute"
            left="12px"
            top="50%"
            transform="translateY(-50%)"
            boxSize="24px"
            borderRadius="full"
            objectFit="cover"
            pointerEvents="none"
            zIndex={2}
          />
        )}
        <Input
          ref={inputRef}
          pl={inputAvatar ? "48px" : isSend ? 3 : undefined}
          pr={isSend ? fieldEnd : undefined}
          h={compact ? "44px" : isSend ? "52px" : undefined}
          bg={compact ? "surface.sunken" : isSend ? "surface.raised" : undefined}
          color={displayAddress ? "transparent" : "fg.primary"}
          title={displayAddress}
          id={fieldId ?? "send-recipient"}
          placeholder={isSend ? "Address, name or contact" : "0x, contacts, .eth, .gwei"}
          value={recipient}
          onFocus={() => { setEditing(true); setSuggestionsOpen(true); }}
          onClick={() => setSuggestionsOpen(true)}
          onChange={(event) => {
            setSuggestionsOpen(true);
            setRecipient(event.target.value);
          }}
          onKeyDown={(event) => {
            if (!showSuggestions) return;
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setActiveSuggestion((index) => (index + 1) % suggestions.length);
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActiveSuggestion((index) => (index - 1 + suggestions.length) % suggestions.length);
            } else if (event.key === "Enter") {
              event.preventDefault();
              const selected = suggestions[activeSuggestion];
              if (selected) {
                selectRecipientAddress(selected.address);
                setSuggestionsOpen(false);
              }
            } else if (event.key === "Escape") {
              event.preventDefault();
              setSuggestionsOpen(false);
            }
          }}
          onBlur={() => {
            setEditing(false);
            window.setTimeout(() => setSuggestionsOpen(false), 100);
          }}
          fontFamily={isSend && !recipient ? "body" : "mono"}
          fontSize={isSend ? "sm" : "md"}
          autoComplete="off"
          spellCheck={false}
          sx={hasPoisoningWarning ? {
            bg: "status.warning.tint",
            borderColor: "status.warning.emphasis",
            _hover: { bg: "status.warning.tint", borderColor: "status.warning.emphasis" },
            _focus: { bg: "status.warning.tint", borderColor: "status.warning.emphasis" },
            _focusVisible: { bg: "status.warning.tint", borderColor: "status.warning.emphasis",
              boxShadow: "0 0 0 1px var(--chakra-colors-status-warning-emphasis)" },
          } : undefined}
          isInvalid={showError}
          role="combobox"
          aria-label="Recipient address, name service, wallet, or contact"
          aria-autocomplete="list"
          aria-expanded={showSuggestions}
          aria-controls={showSuggestions ? suggestionListId : undefined}
          aria-activedescendant={showSuggestions ? `${suggestionListId}-${activeSuggestion}` : undefined}
        />
        {displayAddress && (
          <Box
            aria-hidden="true"
            pointerEvents="none"
            position="absolute"
            inset={`0 ${fieldEnd} 0 13px`}
            display="flex"
            alignItems="center"
          >
            <MiddleTruncatedAddress key={displayAddress} address={displayAddress} />
          </Box>
        )}
        {isSend && (
          <Box position="absolute" right={1.5} insetY={0} display="flex" alignItems="center" zIndex={2}>
            {showLast && (
              <Text
                as="span"
                rounded="full"
                bg="surface.raisedHover"
                color="accent.secondary"
                px={3.5}
                lineHeight="32px"
                fontSize="xs"
                fontWeight="600"
                whiteSpace="nowrap"
                pointerEvents="none"
              >
                Last used
              </Text>
            )}
            <IconButton
              ref={chooserRef}
              aria-label={chooserLabel}
              title={chooserLabel}
              icon={<BookUserIcon />}
              variant="ghost"
              color="fg.secondary"
              _hover={{ color: "fg.primary", bg: "surface.raisedHover" }}
              boxSize="40px"
              onClick={openRecipientPicker}
            />
          </Box>
        )}
        {showSuggestions && (
          <VStack
            id={suggestionListId}
            role="listbox"
            align="stretch"
            spacing={0}
            position="absolute"
            zIndex={20}
            top="calc(100% + 6px)"
            left={0}
            right={0}
            bg="surface.raised"
            border="1px solid"
            borderColor="border.default"
            borderRadius="lg"
            boxShadow="overlay"
            maxH="min(320px, 45vh)"
            overflowY="auto"
          >
            {suggestions.map((suggestion, index) => (
              <Box
                key={suggestion.key}
                id={`${suggestionListId}-${index}`}
                role="option"
                aria-selected={index === activeSuggestion}
                px={3}
                py={2.5}
                cursor="pointer"
                bg={index === activeSuggestion ? "surface.raisedHover" : "transparent"}
                borderBottom={index < suggestions.length - 1 ? "1px solid" : undefined}
                borderColor="border.subtle"
                onMouseEnter={() => setActiveSuggestion(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  selectRecipientAddress(suggestion.address);
                  setSuggestionsOpen(false);
                }}
              >
                <HStack justify="space-between" spacing={3}>
                  <HStack minW={0} spacing={2.5}>
                    {suggestion.account ? (
                      <AccountAvatar
                        account={suggestion.account}
                        ensAvatar={suggestion.account.type === "safe" ? null : suggestion.avatar}
                        size={28}
                      />
                    ) : (
                      <AddressContactAvatar
                        address={suggestion.address}
                        avatar={suggestion.avatar}
                        size={28}
                      />
                    )}
                    <Box minW={0}>
                      <Text fontSize="sm" fontWeight="600" noOfLines={1}>{suggestion.label}</Text>
                      {suggestion.secondaryText.toLowerCase() !== suggestion.label.toLowerCase() && <Text
                        fontSize="xs"
                        color="fg.muted"
                        fontFamily={suggestion.secondaryIsAddress ? "mono" : "inherit"}
                        noOfLines={1}
                      >
                        {suggestion.secondaryText}
                      </Text>}
                    </Box>
                  </HStack>
                  <Text flexShrink={0} fontSize="2xs" color="fg.secondary" textTransform="uppercase" letterSpacing="wide">{suggestion.kind}</Text>
                </HStack>
              </Box>
            ))}
          </VStack>
        )}
      </Box>
      {showError && (
        <Text fontSize="xs" color="chart.negative" fontWeight="700" mt={1}>
          {error || "Invalid address or name"}
        </Text>
      )}
      {isRecipientContract && !deferContractCheck && (
        <ContractRecipientNotice
          acknowledgeContract={acknowledgeContract}
          setAcknowledgeContract={setAcknowledgeContract}
        />
      )}
    </Box>
  );
}

export function RecipientIdentity({ recipientState, explorerUrl, chooserPlacement }:
  Pick<RecipientSectionProps, "recipientState" | "explorerUrl" | "chooserPlacement">) {
  const { recipient, isValid, isResolving, networkMismatch, resolvedAddress, isLoadingExtras, resolvedName } = recipientState;
  const destination = recipient && isValid && !isResolving && !networkMismatch ? resolvedAddress : null;
  const isNameInput = recipientState.isXns || isResolvableName(recipient);
  return (
    <>
      {recipient && (isResolving || isLoadingExtras) && (
        <HStack spacing={1.5} flexShrink={0} role="status">
          <LoadingDots />
          {isResolving && (
            <Text fontSize="xs" color="text.tertiary" fontWeight="700">
              Resolving...
            </Text>
          )}
        </HStack>
      )}
      {destination && (
        <LabeledAddressPopover
          chainId={recipientState.chainId}
          address={destination}
          addressOnly={isNameInput}
          showFallbackAvatar={chooserPlacement === "field"}
          contextLabel="recipient address"
          explorer={explorerUrl}
          label={!isNameInput && resolvedName ? resolvedName : truncateAddress(destination)}
          maxW="180px"
        />
      )}
    </>
  );
}
