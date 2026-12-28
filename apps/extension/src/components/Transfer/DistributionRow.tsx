import { CloseIcon } from "@chakra-ui/icons";
import { Box, HStack, IconButton, Input, Text } from "@chakra-ui/react";
import { useLayoutEffect } from "react";
import { createPortal } from "react-dom";
import { formatUsd } from "@/lib/currencyFormatUtils";
import type { PortfolioToken } from "@/chrome/portfolio/api";
import type { Account } from "@/chrome/types";
import { RecipientIdentity, RecipientSection } from "./RecipientSection";
import { TransferRecipientPicker } from "./RecipientPicker";
import { RecipientSafetyNotice } from "./RecipientSafetyNotice";
import { EnsRecipientHistoryNotice } from "./EnsRecipientHistoryNotice";
import { useTransferRecipient } from "./hooks/useTransferRecipient";
import { useRecipientCheck, type RecipientReferences } from "./hooks/useSendRecipientSafety";

export function DistributionRow({ id, index, accounts, initialRecipient, chainId, fromAddress, explorerUrl,
  amount, token, onAmount, onRemove, report, picker, references }: {
  references: RecipientReferences;
  id: number; index: number; accounts: Account[]; initialRecipient: string;
  chainId: number; fromAddress: string; explorerUrl: string; amount: string; token: PortfolioToken | null;
  onAmount: (value: string) => void; onRemove?: () => void;
  report: (id: number, address: string, picking: boolean) => void; picker: HTMLDivElement | null;
}) {
  const state = useTransferRecipient({
    accounts, initialRecipient, chainId, fromAddress, allowInteroperableNames: true, debounceErrors: true,
  });
  const { recipient, isRecipientPickerOpen, isRecipientContract, acknowledgeContract } = state;
  const address = state.isValid && !state.isResolving && state.matchesNetwork ? state.resolvedAddress : null;
  const safety = useRecipientCheck({ recipient, resolvedAddress: address, fromAddress, chainId }, references);
  const ready = address && safety.canProceed && !state.isCheckingRecipientKind &&
    (!isRecipientContract || acknowledgeContract) ? address : "";
  useLayoutEffect(() => report(id, ready, isRecipientPickerOpen), [report, id, ready, isRecipientPickerOpen]);
  const usd = Number(amount) * (token?.priceUsd ?? 0);
  const usdLabel = usd > 0 && Number.isFinite(usd) ? formatUsd(usd) : null;
  const label = "Recipient " + (index + 1);
  return (
    <Box>
      {picker && isRecipientPickerOpen && createPortal(<TransferRecipientPicker recipientState={state} />, picker)}
      <HStack justify="space-between" minH="34px" mb={1}>
        <Text as="label" htmlFor={"payee-" + id} color="fg.secondary" fontSize="sm" fontWeight="600">{label}</Text>
        <RecipientIdentity recipientState={state} explorerUrl={explorerUrl} chooserPlacement="field" />
      </HStack>
      <HStack align="start">
        <Box flex={1} minW={0}>
          <RecipientSection compact fieldId={"payee-" + id} chooserPlacement="field" recipientState={state}
            explorerUrl={explorerUrl} hasPoisoningWarning={!!safety.match} />
        </Box>
        {onRemove && <IconButton aria-label={"Remove recipient " + (index + 1)} variant="ghost" h="44px"
          _hover={{ color: "chart.negative", bg: "transparent" }}
          icon={<CloseIcon boxSize="12px" />} onClick={onRemove} />}
      </HStack>
      {state.networkMismatch && <Text color="chart.negative" fontSize="xs">This recipient specifies another network.</Text>}
      {address && accounts.some(a => a.compromised && a.address.toLowerCase() === address.toLowerCase()) &&
        <Text color="chart.negative" fontSize="xs">Compromised recipient. Funds sent here can be stolen.</Text>}
      {!state.isXns && <EnsRecipientHistoryNotice recipient={state.interoperableName?.isEnsName
        ? state.interoperableName.addressOrName : recipient} address={address} chainId={chainId} />}
      {address && (safety.match || safety.status !== "ready") && <RecipientSafetyNotice address={address} safety={safety} />}
      <HStack mt={1.5} minW={0} bg="surface.raised" borderWidth="1px" borderColor="border.subtle" rounded="lg" pr={3} _focusWithin={{ borderColor: "accent.secondary" }}>
        <Input variant="unstyled" flex={1} h="40px" px={3} minW={0} fontFamily="mono" inputMode="decimal"
          aria-label={label + " amount"} placeholder="0.0" value={amount} onChange={e => onAmount(e.target.value)} />
        {usdLabel && (
          <Text fontSize="xs" color="fg.secondary" maxW="42%" isTruncated title={usdLabel}>
            {usdLabel}
          </Text>
        )}
        <Text fontSize="sm" color="fg.secondary" flexShrink={0} maxW="30%" isTruncated>{token?.symbol}</Text>
      </HStack>
    </Box>
  );
}
