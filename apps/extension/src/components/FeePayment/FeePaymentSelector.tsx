import { createContext, useContext, useEffect, useState } from "react";
import { TankConsent, type ConsentSender } from "../GasTank/TankConsent";
import { ChevronDownIcon, InfoOutlineIcon } from "@chakra-ui/icons";
import {
  Button,
  HStack,
  IconButton,
  Tooltip,
  Spinner,
  Text,
  VStack,
  VisuallyHidden,
  useDisclosure,
} from "@chakra-ui/react";

import type { FeePaymentOption } from "@/chrome/feePayment/capabilities";
import type { FeePaymentTokenId } from "@/chrome/feePayment/tokens";
import LoadingDots from "../LoadingDots";
import ShapesLoader from "@/components/Chat/ShapesLoader";
import { WalletBalanceIcon } from "@/components/shared/WalletBalanceIcon";
import TokenLogo from "@/components/TokenLogo";
import { ActionSheet, type ActionSheetChoice } from "@/components/ui";
import {
  formatTokenAmount,
  orderedFeeOptions,
  type NativeFeePaymentSummary,
} from "@/components/feePaymentUi";

import { useFeePaymentOptions } from "./hooks/useFeePaymentOptions";
import { FeeQuoteError } from "./FeeQuoteError";
import { isTransactionSignatureExpired } from "./model/quoteError";
import { useFeePaymentQuote } from "./hooks/useFeePaymentQuote";

export type FeePaymentRequestKind =
  | "bunker"
  | "transaction"
  | "batch"
  | "crossDapp"
  | "safe"
  | "swap";

export function FeeBalance({ children }: { children: React.ReactNode }) {
  return (
    <HStack as="span" spacing={1} align="center">
      <WalletBalanceIcon size="14px" />
      <VisuallyHidden>Balance </VisuallyHidden>
      <span>{children}</span>
    </HStack>
  );
}

// An optional funding action, separate from fee-token quotes and approvals.
export const FeeFundingContext = createContext<{
  choice: ActionSheetChoice;
  sender?: ConsentSender;
  feeHint?: string;
  waiting?: boolean;
  coversMinimum?: boolean;
  quoteInsufficient?: boolean;
  loadBalance?: (prefetch?: boolean) => void;
  onSelect: (selected: boolean) => void;
} | null>(null);

interface FeePaymentSelectorProps {
  txId: string;
  chainId: number;
  value: FeePaymentTokenId;
  quote: FeePaymentQuoteSummary | null;
  disabled?: boolean;
  onExpiredRequestRetry?: () => void;
  onQuoteErrorRetry?: () => void;
  requestKind?: FeePaymentRequestKind;
  accountId?: string;
  requestPayload?: {
    chainId: number;
    calls: Array<{ to: string; data?: string; value?: string }>;
  };
  nativeLoading?: boolean;
  nativeSummary?: NativeFeePaymentSummary | null;
  onOptionsLoadingChange?: (loading: boolean) => void;
  onChange: (value: FeePaymentTokenId) => void;
  onQuoteChange: (quote: FeePaymentQuoteSummary | null) => void;
}

export interface FeePaymentQuoteSummary {
  quoteId: string | null;
  tokenId: `0x${string}`;
  tokenAddress: `0x${string}`;
  tokenSymbol: string;
  tokenDecimals: number;
  tokenStablecoin: boolean;
  maximumTokenCost: string;
  tokenBalance: string;
  expiresAt: number;
  approvalAdded: boolean;
  approvalAmount: string | null;
  paymaster: `0x${string}`;
  userOperationNonce: `0x${string}`;
  sufficientBalance: boolean;
  needsAuthorization: boolean;
}

export function FeePaymentSelector({
  txId,
  chainId,
  value,
  quote,
  disabled,
  onExpiredRequestRetry,
  onQuoteErrorRetry,
  requestKind = "transaction",
  accountId,
  requestPayload,
  nativeSummary, nativeLoading,
  onOptionsLoadingChange,
  onChange,
  onQuoteChange,
}: FeePaymentSelectorProps) {
  const funding = useContext(FeeFundingContext);
  const { options, loading, identity: requestIdentity, markManualSelection, shouldSelect, selectionHandled } = useFeePaymentOptions({
    txId, chainId, requestKind, accountId, requestPayload, value, funding,
    nativeInsufficient: nativeSummary?.insufficient === true,
    nativeZero: nativeSummary?.rawBalance === "0",
    disabled: Boolean(disabled), onChange, onOptionsLoadingChange,
  });
  const { quoteLoading, quoteError, requestQuote, resetQuoteState } = useFeePaymentQuote({
    requestIdentity, txId, requestKind, accountId, requestPayload,
    value, quote, options, disabled: Boolean(disabled), onQuoteChange,
  });
  const sheet = useDisclosure();
  const funded = funding?.choice.isSelected;
  const isTokenPayment = value !== "native";

  // Native is also the internal value for Gas Tank. Keep the picker neutral
  // until we know which one will actually pay, even if tokens arrive first.
  const resolving = !funded && (loading || (!isTokenPayment && !disabled && !selectionHandled &&
    (shouldSelect || (nativeLoading && !nativeSummary))));

  const selected = options.find((option) => option.id === value);
  const maximumTokenCost = quote?.maximumTokenCost ?? null;
  const tokenBalance = quote?.tokenBalance ?? selected?.balance ?? null;
  const tokenDecimals = quote?.tokenDecimals ?? selected?.decimals ?? 18;
  const tokenSymbol = quote?.tokenSymbol ?? selected?.symbol ?? "Token";
  const isStablecoin = quote?.tokenStablecoin ?? selected?.stablecoin === true;
  const sufficientBalance = quote?.sufficientBalance !== false;
  const formattedMaximum = maximumTokenCost
    ? formatTokenAmount(maximumTokenCost, tokenDecimals)
    : null;
  const formattedBalance = tokenBalance
    ? formatTokenAmount(tokenBalance, tokenDecimals)
    : null;
  const displayedQuoteError = quoteError || (
    quote && !quote.sufficientBalance
      ? `Insufficient ${tokenSymbol} balance for the maximum gas charge`
      : ""
  );
  const tokenLogo = (option: FeePaymentOption, size = "18px") => (
    <TokenLogo
      symbol={option.symbol}
      logoUrl={option.logoUrl}
      nativeChainId={option.id === "native" ? chainId : undefined}
      size={size}
      fontSize="7px"
    />
  );
  const [consent, setConsent] = useState<string>();
  useEffect(() => {
    if (disabled || consent !== funding?.sender?.scope) setConsent(undefined);
  }, [disabled, consent, funding?.sender?.scope]);
  const selectOption = (optionId: string, approved = false) => {
    if (funding && optionId === funding.choice.id) {
      sheet.onClose();
      markManualSelection();
      if (!approved && funding.sender) {
        setConsent(funding.sender.scope);
        return;
      }
      funding.onSelect(true);
      onChange("native");
      resetQuoteState();
      onQuoteChange(null);
      return;
    }
    const option = options.find((candidate) => candidate.id === optionId);
    if (!option?.available) return;
    funding?.onSelect(false);
    markManualSelection();
    onChange(option.id);
    sheet.onClose();
    if (option.id === "native") {
      resetQuoteState();
      onQuoteChange(null);
    } else {
      requestQuote(option.id);
    }
  };

  return (
    <VStack align="stretch" spacing={1.5}>
      <HStack justify="space-between" minH="30px">
        <HStack spacing={0}>
          <Text color="fg.secondary" fontSize="xs" fontWeight="600">
            Pay network fee with
          </Text>
          {funded && funding.waiting ? (
            <HStack w="24px" h="32px" justify="center" role="status" aria-label="Checking refill">
              <Spinner boxSize="13px" color="accent.highlight" />
            </HStack>
          ) : funded && funding.feeHint && (
            <Tooltip label={funding.feeHint} whiteSpace="pre-line" placement="top" hasArrow fontSize="xs" openDelay={150}>
              <IconButton aria-label="Gas Tank fee breakdown" icon={<InfoOutlineIcon boxSize="13px" />}
                variant="ghost" size="xs" color="fg.secondary" />
            </Tooltip>
          )}
        </HStack>
        <Button
          aria-label={resolving ? "Choose network fee payment" : undefined}
          size="xs"
          h="30px"
          px={3}
          borderRadius="md"
          borderWidth="1px"
          borderColor="border.subtle"
          bg="surface.raised"
          color="fg.primary"
          fontSize="xs"
          isDisabled={disabled || options.length === 0}
          rightIcon={<ChevronDownIcon />}
          _hover={{ bg: "surface.raisedHover" }}
          onClick={() => { sheet.onOpen(); funding?.loadBalance?.(); }}
        >
          {resolving ? (
            <HStack w="74px" justify="center"><LoadingDots color="fg.muted" /></HStack>
          ) : <HStack spacing={1.5}>
            {funded ? funding.choice.icon : selected && tokenLogo(selected)}
            <Text as="span" fontSize="xs" fontWeight="700" isTruncated maxW={funded ? "26vw" : undefined} title={funded && typeof funding.choice.label === "string" ? funding.choice.label : undefined}>
              {funded ? funding.choice.label : selected?.symbol ?? "Choose"}
            </Text>
          </HStack>}
        </Button>
      </HStack>
      {funded && !funding.waiting && funding.choice.unavailable && !sheet.isOpen && (
        <HStack spacing={2} justify="space-between">
          <Text role="alert" fontSize="xs" color="status.error.fg">{funding.choice.unavailable.reason}</Text>
          {funding.choice.unavailable.action}
        </HStack>
      )}
      {isTokenPayment && quoteLoading && !quote?.quoteId && (
        <HStack w="full" justify="center" spacing={2} role="status" aria-live="polite">
          <ShapesLoader size="6px" />
          <Text color="fg.muted" fontSize="2xs">Estimating Fees</Text>
        </HStack>
      )}
      {isTokenPayment && formattedMaximum && (
        <HStack
          justify="space-between" align="start" spacing={3}
          pt={2} mt={1} borderTopWidth="1px" borderColor="border.subtle"
          data-token-fee-summary
        >
          <Text color="fg.secondary" fontSize="xs" fontWeight="600" flexShrink={0}>
            Maximum fee
          </Text>
          <VStack align="end" spacing={0.5} minW={0} textAlign="right">
            <Text
              color={sufficientBalance ? "fg.primary" : "status.error.fg"}
              fontSize="sm" fontWeight="600" lineHeight="short"
              sx={{ fontVariantNumeric: "tabular-nums" }} overflowWrap="anywhere"
            >
              {formattedMaximum}{" "}
              <Text as="span" color="fg.secondary" fontSize="xs" fontWeight="500">
                {tokenSymbol}
              </Text>
            </Text>
            {isStablecoin && (
              <Text color="fg.muted" fontSize="2xs" sx={{ fontVariantNumeric: "tabular-nums" }}>
                {Number(formattedMaximum) > 0 && Number(formattedMaximum) < 0.01
                  ? "< $0.01"
                  : `≈ ${new Intl.NumberFormat("en-US", {
                      style: "currency", currency: "USD",
                    }).format(Number(formattedMaximum))}`}
              </Text>
            )}
          </VStack>
        </HStack>
      )}
      {!disabled && funding?.sender && consent === funding.sender.scope && <TankConsent
        key={consent} sender={funding.sender} cancel={() => setConsent(undefined)}
        proceed={() => { setConsent(undefined); selectOption(funding.choice.id, true); }} />}
      <ActionSheet
        isOpen={sheet.isOpen}
        onClose={sheet.onClose}
        title="Pay network fee with"
        selectionTone="highlight"
        choices={orderedFeeOptions(options, nativeSummary?.rawBalance).flatMap<ActionSheetChoice>((option) => {
          const isSelectedToken = !resolving && !funded && option.id === value;
          const optionBalance = isSelectedToken && formattedBalance
            ? formattedBalance
            : option.balance
              ? formatTokenAmount(option.balance, option.decimals)
              : null;
          const choice = {
            id: option.id,
            label: option.symbol,
            icon: tokenLogo(option, "24px"),
            description: option.unavailableReason ??
              (option.id !== "native"
                ? isSelectedToken && formattedMaximum
                  ? <>
                      {!sufficientBalance && "Insufficient balance · "}
                      {option.stablecoin
                        ? `≈ $${Number(formattedMaximum).toFixed(4)}`
                        : `Up to ${formattedMaximum} ${option.symbol}`}
                      <FeeBalance>{optionBalance ?? "—"} {option.symbol}</FeeBalance>
                    </>
                  : optionBalance
                    ? <FeeBalance>{optionBalance} {option.symbol}</FeeBalance>
                    : "Balance unavailable"
                : nativeSummary
                  ? <>
                      {nativeSummary.insufficient && "Insufficient balance · "}{nativeSummary.amount}
                      {nativeSummary.fiat && ` ${nativeSummary.fiat}`}
                      <FeeBalance>{nativeSummary.balance}</FeeBalance>
                    </>
                  : "Pay directly with the chain's native token"),
            isSelected: isSelectedToken,
            isDisabled: !option.available,
          };
          return option.id === "native" && funding ? [choice, funding.choice] : [choice];
        })}
        onSelect={selectOption}
      />
      {isTokenPayment && displayedQuoteError && (
        <FeeQuoteError
          error={displayedQuoteError} isSwap={requestKind === "swap"}
          disabled={disabled}
          onRetry={() => {
            if (onQuoteErrorRetry) {
              onQuoteErrorRetry();
            } else if (onExpiredRequestRetry && isTransactionSignatureExpired(displayedQuoteError)) {
              onExpiredRequestRetry();
            } else requestQuote();
          }}
        />
      )}
    </VStack>
  );
}
