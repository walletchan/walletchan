import { isDirectSigningAccountType } from "@/chrome/accounts/accountTypePolicy";
import { MultiTokenFlow } from "../MultiToken/lazy";
import { RecipientChainNotice } from "./RecipientChainNotice";
import { Text, VStack } from "@chakra-ui/react";
import { memo, useCallback, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { PortfolioToken } from "@/chrome/portfolio/api";
import { SendFooter } from "./SendFooter";
import { AppHeader, AppScreen, ScreenBody } from "@/components/ui";
import { useNetworks } from "@/contexts/NetworksContext";
import { getResolvedChainById, getVisibleChains } from "@/lib/chains";
import { SendOptionsMenu } from "./SendOptionsMenu";
import { CalldataSection } from "./CalldataSection";
import { DeploymentBanner } from "./DeploymentBanner";
import { NetworkPicker } from "./NetworkPicker";
import { TransferRecipientPicker } from "./RecipientPicker";
import { EnsRecipientHistoryNotice } from "./EnsRecipientHistoryNotice";
import { RecipientSection } from "./RecipientSection";
import { RecipientSafetyNotice } from "./RecipientSafetyNotice";
import { useSendRecipientSafety } from "./hooks/useSendRecipientSafety";
import { SponsorshipEligibilityNotice, TransferNotices } from "./TransferNotices";
import { TokenSelectionSection } from "./TokenSelectionSection";
import { useSponsoredTransfer } from "./hooks/useSponsoredTransfer";
import { useTransferCatalog } from "./hooks/useTransferCatalog";
import { useTransferPreparation } from "./hooks/useTransferPreparation";
import { useTransferRecipient } from "./hooks/useTransferRecipient";
import { useTransferSubmission } from "./hooks/useTransferSubmission";
import type { TokenTransferProps } from "./types";

function TokenTransfer({
  accountId, token: initialToken,
  fromAddress,
  chainId,
  accountType,
  accounts = [],
  selectableChainIds,
  onBack,
  onTransferInitiated,
}: TokenTransferProps) {
  const { networksInfo } = useNetworks();
  const [isNetworkPickerOpen, setIsNetworkPickerOpen] = useState(false);
  const [multiple, setMultiple] = useState(false);
  const dataInput = useRef<HTMLTextAreaElement>(null);
  const catalog = useTransferCatalog({
    initialToken,
    initialChainId: chainId,
    fromAddress,
    networksInfo,
  });
  const recipientState = useTransferRecipient({
    accounts,
    fromAddress,
    chainId: catalog.selectedChainId,
    allowInteroperableNames: true,
  });
  const compromised = accounts.some(a => a.id === accountId && a.compromised);
  const preparation = useTransferPreparation({
    compromised,
    accountType,
    token: catalog.selectedToken,
    fromAddress,
    recipient: recipientState.recipient,
    resolvedAddress: recipientState.resolvedAddress,
  });
  const recipientSafety = useSendRecipientSafety({
    recipient: recipientState.recipient,
    resolvedAddress: recipientState.isValid && !recipientState.isResolving ? recipientState.resolvedAddress : null,
    fromAddress,
    chainId: catalog.selectedChainId,
  });

  const eligibleChainIds = useMemo(() => new Set(
    getVisibleChains(networksInfo, accountType, chainId)
      .filter((chain) => !selectableChainIds || selectableChainIds.has(chain.chainId))
      .map((chain) => chain.chainId),
  ), [networksInfo, accountType, chainId, selectableChainIds]);
  const allChains = useMemo(() => [
    catalog.selectedChainId,
    ...[...eligibleChainIds].filter((candidate) => candidate !== catalog.selectedChainId),
  ], [catalog.selectedChainId, eligibleChainIds]);

  const getChainName = useCallback(
    (candidateChainId: number) =>
      getResolvedChainById(candidateChainId, networksInfo)?.name ??
      `Chain ${candidateChainId}`,
    [networksInfo],
  );
  const getNativeSymbol = useCallback(
    (candidateChainId: number) =>
      getResolvedChainById(candidateChainId, networksInfo)?.nativeCurrency
        .symbol,
    [networksInfo],
  );
  const chainName = getChainName(catalog.selectedChainId);
  const networkOptions = useMemo(
    () =>
      allChains.map((candidateChainId) => ({
        chainId: candidateChainId,
        name: getChainName(candidateChainId),
        nativeSymbol: getNativeSymbol(candidateChainId),
        balanceUsd: catalog.chainBalances.get(candidateChainId) ?? 0,
        isFunded: catalog.fundedChainIds.has(candidateChainId),
        isSelectable: eligibleChainIds.has(candidateChainId),
      })),
    [
      allChains,
      catalog.chainBalances,
      catalog.fundedChainIds,
      getChainName,
      getNativeSymbol,
      eligibleChainIds,
    ],
  );
  const explorerUrl =
    getResolvedChainById(catalog.selectedChainId, networksInfo)?.explorer ?? "";

  const sponsored = useSponsoredTransfer({
    token: compromised ? null : catalog.selectedToken,
    fromAddress,
    accountType,
    onTransferInitiated,
  });
  const submission = useTransferSubmission({
    token: catalog.selectedToken,
    fromAddress,
    accountType,
    resolvedAddress: recipientState.resolvedAddress,
    tokenAmount: preparation.tokenAmount,
    isMaxSelected: preparation.isMaxSelected,
    chainName,
    isNativeToken: preparation.isNativeToken,
    trimmedHexData: preparation.trimmedHexData,
    isContractDeployment: preparation.isContractDeployment,
    sponsored,
    recipientSafetyPasses: recipientState.matchesNetwork && (preparation.isContractDeployment || recipientSafety.canProceed),
    expectedRecipientChainId: recipientState.expectedChainId,
    onTransferInitiated,
  });
  const isBusy = submission.isSubmitting || sponsored.isCheckingStatus;

  const recipientGatesPass = preparation.isContractDeployment
    ? preparation.canDeploy && preparation.hasNativeCalldata
    : recipientState.isValid &&
      !recipientState.isResolving &&
      !recipientState.isCheckingRecipientKind &&
      recipientSafety.canProceed &&
      (!recipientState.isRecipientContract ||
        recipientState.acknowledgeContract);
  const canSubmit = Boolean(
    catalog.selectedToken &&
      catalog.selectedToken.chainId === catalog.selectedChainId &&
      recipientState.matchesNetwork &&
      eligibleChainIds.has(catalog.selectedChainId) &&
      recipientGatesPass &&
      preparation.isAmountValid() &&
      !isBusy &&
      preparation.isHexDataValid,
  );

  const decodeCalldataDisabledReason = (() => {
    if (!recipientState.recipient.trim()) {
      return "Enter a recipient to decode against.";
    }
    if (recipientState.isResolving) return "Resolving recipient.";
    if (!recipientState.isValid || !recipientState.resolvedAddress) {
      return "Use a valid recipient.";
    }
    return null;
  })();

  const resetSelectionFields = () => preparation.resetForSelection();
  const handleChainChange = (selectedChainId: number) => {
    catalog.changeChain(selectedChainId);
    resetSelectionFields();
    setIsNetworkPickerOpen(false);
  };
  const handleTokenSelect = (token: PortfolioToken) => {
    catalog.selectToken(token);
    resetSelectionFields();
  };
  const handleCustomTokenSelect = (token: PortfolioToken) => {
    catalog.selectCustomToken(token);
    resetSelectionFields();
  };

  if (isNetworkPickerOpen) {
    return (
      <NetworkPicker
        chainIds={allChains}
        selectedChainId={catalog.selectedChainId}
        getChainName={getChainName}
        getNativeSymbol={getNativeSymbol}
        chainBalances={catalog.chainBalances}
        fundedChainIds={catalog.fundedChainIds}
        selectableChainIds={eligibleChainIds}
        onSelect={handleChainChange}
        onBack={() => setIsNetworkPickerOpen(false)}
      />
    );
  }

  const recipientPicker = recipientState.isRecipientPickerOpen ? (
    <TransferRecipientPicker recipientState={recipientState} />
  ) : null;

  const multiSigner = accountId && isDirectSigningAccountType(accountType) &&
    !preparation.isContractDeployment && !preparation.hasNativeCalldata && preparation.isHexDataValid
    ? { accountId, accountType, fromAddress } : null;
  const recipientField = (
    <VStack align="stretch" spacing={0}>
      <RecipientSection
        chooserPlacement="field"
        recipientState={recipientState} deferContractCheck={multiple && !!multiSigner}
        explorerUrl={explorerUrl}
        hasPoisoningWarning={Boolean(recipientSafety.match) && recipientState.isValid && !recipientState.isResolving}
      />
      {recipientState.isValid && !recipientState.isResolving && accounts.some((a) =>
        a.compromised && a.address.toLowerCase() === recipientState.resolvedAddress?.toLowerCase()) && (
        <Text role="alert" mt={1} fontSize="sm" color="status.error.emphasis">
          Compromised recipient. Funds sent here can be stolen.
        </Text>
      )}
      {recipientState.networkMismatch && recipientState.expectedChainId !== null && (
        <RecipientChainNotice expectedChainId={recipientState.expectedChainId}
          networksInfo={networksInfo} selectableChainIds={eligibleChainIds} isDisabled={isBusy}
          onSwitch={handleChainChange} />
      )}
      {!recipientState.isXns && <EnsRecipientHistoryNotice recipient={recipientState.interoperableName?.isEnsName
        ? recipientState.interoperableName.addressOrName : recipientState.recipient}
        address={recipientState.isValid && !recipientState.isResolving ? recipientState.resolvedAddress : null}
        chainId={catalog.selectedChainId} />}
    </VStack>
  );
  const recipientNotice = !preparation.isContractDeployment && recipientState.isValid && !recipientState.isResolving
    && recipientState.resolvedAddress && (recipientSafety.status !== "ready" || recipientSafety.match) ? (
      <RecipientSafetyNotice safety={recipientSafety} address={recipientState.resolvedAddress} />
    ) : undefined;
  const footer = {
    notice: recipientNotice,
    warnRecipient: !preparation.isContractDeployment && !!recipientSafety.match && !recipientSafety.canProceed,
    onCancel: onBack,
  };
  if (multiple && multiSigner) {
    return <MultiTokenFlow key={accountId} mode="send" signer={multiSigner}
      rescueAccount={accounts.find(a => a.id === accountId && a.compromised)}
      holdings={catalog.allTokens} initialToken={catalog.selectedToken} initialAmount={preparation.isNativeToken && preparation.isMaxSelected ? catalog.selectedToken?.balance : preparation.tokenAmount}
      initialNativeMax={preparation.isNativeToken && preparation.isMaxSelected}
      field={recipientField} picker={recipientPicker} footer={footer}
      address={recipientState.isValid && !recipientState.isResolving && recipientState.matchesNetwork &&
        recipientSafety.canProceed ? recipientState.resolvedAddress : null}
      expectedChainId={recipientState.expectedChainId} onBack={() => setMultiple(false)}
      onSingle={({ token, amount, nativeMax }, percent) => {
        catalog.selectToken(token);
        preparation.resetForSelection(amount, percent, nativeMax);
        setMultiple(false);
      }}
      onDone={(txId) => onTransferInitiated(true, txId)} />;
  }
  if (recipientPicker) return recipientPicker;
  return (
    <AppScreen stickyActionClearance={4}>
      <AppHeader
        title="Send"
        onBack={onBack}
        trailing={preparation.isNativeToken && (
          <SendOptionsMenu
            mode={preparation.calldataMode}
            canDeploy={preparation.canDeploy}
            isDisabled={isBusy}
            onSelect={(mode) => {
              // Focus before the menu closes so it won't return focus to the trigger
              // or interrupt a subsequent edit in the amount field.
              flushSync(() => preparation.setCalldataMode(mode));
              dataInput.current?.focus();
            }}
          />
        )}
      />
      <ScreenBody pt={3} pb={3}>
        <VStack spacing={4} align="stretch">
          {preparation.isContractDeployment ? <DeploymentBanner /> : recipientField}
          <SponsorshipEligibilityNotice
            accountType={accountType}
            sponsored={sponsored}
          />
          <TokenSelectionSection
            preparation={preparation}
            onAddTokens={multiSigner && !isBusy ? () => setMultiple(true) : undefined}
            selectedChainId={catalog.selectedChainId}
            chainName={chainName}
            token={catalog.selectedToken}
            holdings={catalog.holdings}
            holdingsLoading={catalog.holdingsLoading}
            resolvedCustomToken={catalog.resolvedCustomToken}
            customTokenLoading={catalog.customTokenLoading}
            customTokenError={catalog.customTokenError}
            networkOptions={networkOptions}
            onOpenNetworkPicker={() => setIsNetworkPickerOpen(true)}
            onSelectChain={handleChainChange}
            onSelectToken={handleTokenSelect}
            onResolveCustomAddress={catalog.resolveCustomAddress}
            onSelectCustomToken={handleCustomTokenSelect}
          />

          {preparation.isNativeToken && preparation.calldataMode && (
            <CalldataSection
              inputRef={dataInput}
              isDisabled={isBusy}
              preparation={preparation}
              decodeDisabledReason={decodeCalldataDisabledReason}
              fromAddress={fromAddress}
              resolvedAddress={recipientState.resolvedAddress}
              chainId={catalog.selectedChainId}
            />
          )}
          <TransferNotices
            accountType={accountType}
            sponsored={sponsored}
            isBusy={isBusy}
            canFallbackSend={canSubmit}
            onFallbackSend={submission.sendFallback}
          />
        </VStack>
      </ScreenBody>

      <SendFooter
        {...footer}
        fromAddress={fromAddress}
        chainId={catalog.selectedChainId}
        canSubmit={canSubmit}
        isBusy={isBusy}
        onSubmit={() => submission.submit(canSubmit)}
        intent={sponsored.isSponsoredFlow ? "sponsored" : preparation.isContractDeployment ? "deploy" : "send"}
      />
    </AppScreen>
  );
}

export default memo(TokenTransfer);
