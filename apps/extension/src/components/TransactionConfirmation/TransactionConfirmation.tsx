import { EstimatedChangesHeading, RequestChainContext } from "@/components/RequestConfirmation/EstimatedChangesHeading";
import { useRefillChoice } from "../GasTank/useRefillChoice";
import { FeeFundingContext } from "../FeePayment/FeePaymentSelector";
import { WalletConnectReconnectModal } from "@/components/AddAccount/WalletConnectReconnectModal";
import { GridPlusReconnect, GRIDPLUS_DISCONNECTED } from "@/components/GridPlus/GridPlusReconnect";
import { isHardwareAccountType } from "@/chrome/hardware/accountCapabilities";
import { SponsoredConfirmationScreen } from "../Rescue/SponsoredCalls";
import { requestTarget } from "@/chrome/rescue/sponsoredTypes";
import { memo, useEffect, useState } from "react";
import { getChainConfig } from "@/constants/chainConfig";
import { useNetworks } from "@/contexts/NetworksContext";
import { getResolvedChainById } from "@/lib/chains";
import { useIconChipBg, useStripTokens } from "@/theme";
import { AdvancedDetails } from "./AdvancedDetails";
import { RejectActionButton } from "./ConfirmationActions";
import { ReviewActions } from "../shared/TransactionNote";
import { CopyButton } from "./CopyButton";
import type { FeePaymentQuoteSummary } from "@/components/FeePaymentSelector";
import { QueueNavigation } from "@/components/RequestConfirmation/QueueNavigation";
import { ForceInclusionScreen, TransactionSentScreen } from "./StateScreens";
import { TransactionActionNotice } from "./TransactionActionNotice";
import { TransactionPrimaryAction } from "./TransactionPrimaryAction";
import { TransactionContext } from "./TransactionContext";
import { TransactionDecisionSummary } from "./TransactionDecisionSummary";
import { getDecodedActionFallback, shouldShowTransactionEstimatedChanges } from "./transactionPresentation";
import { PrivacyShieldRequestContext, PrivacyShieldTransactionOutcome, TransactionFinancialImpact, TransactionOutcome } from "./TransactionSummary";
import type { TransactionConfirmationProps } from "./types";
import { useTransactionActions } from "./useTransactionActions";
import { useTransactionBatchEligibility } from "./useTransactionBatchEligibility";
import { useTransactionMetadata } from "./useTransactionMetadata";
import { useTransactionNonce } from "./useTransactionNonce";
import { useTransactionReviewState } from "./useTransactionReviewState";
import { replacementGasSelectionError } from "@/lib/transactionReplacement";
import { createTransactionApprovalCleanup } from "./approvalCleanupAdapter";
import { useImpersonatedTransactionCapability } from "./useImpersonatedTransactionCapability";

function TransactionConfirmation({
  txRequest, rescueAccount,
  currentIndex,
  totalCount,
  isInSidePanel,
  accountType,
  onBack,
  onConfirmed,
  onRejected,
  onRejectAll,
  onBeforeReject,
  onNavigate,
  crossDappBatch,
  onAddedToBatch,
}: TransactionConfirmationProps) {
  const { networksInfo } = useNetworks();
  const { bg: stripBg, fg: stripFg } = useStripTokens();
  const iconChipBg = useIconChipBg();
  const { tx } = txRequest;
  const resolvedChain = getResolvedChainById(tx.chainId, networksInfo);
  const chainConfig = getChainConfig(tx.chainId);
  const resolvedChainName = resolvedChain?.name ?? txRequest.chainName;
  const explorer = resolvedChain?.explorer || chainConfig.explorer;
  const delegation7702 = txRequest.delegation7702Meta;
  const is7702Revoke = delegation7702?.kind === "revoke";
  const is7702SetDelegate = delegation7702?.kind === "setDelegate";
  const isErc7715PermissionRevoke = !!txRequest.erc7715PermissionRevokeMeta;
  const replacement = txRequest.replacement;
  const isPrivacyShield = !!txRequest.privacyShieldMeta;
  const isPrivacyDirectUnshield = !!txRequest.privacyUnshieldMeta;
  const [decodedFunctionName, setDecodedFunctionName] = useState<string>();
  const [feePaymentToken, setFeePaymentToken] = useState<"native" | `0x${string}`>("native");
  const [feePaymentQuote, setFeePaymentQuote] =
    useState<FeePaymentQuoteSummary | null>(null);
  const canSendImpersonatedTransaction = useImpersonatedTransactionCapability({
    accountType,
    chainId: tx.chainId,
    rpcUrl: resolvedChain?.rpcUrl,
    requestId: txRequest.id,
  });

  const metadata = useTransactionMetadata(
    txRequest,
    resolvedChain?.nativeCurrency.symbol,
  );
  const review = useTransactionReviewState(txRequest, accountType);
  const transactionNonce = useTransactionNonce(txRequest.id, rescueAccount ? undefined : accountType);
  useEffect(() => {
    if (review.forceInclusion || replacement) {
      setFeePaymentToken("native");
      setFeePaymentQuote(null);
    }
  }, [replacement, review.forceInclusion]);
  useEffect(() => {
    setFeePaymentToken("native");
    setFeePaymentQuote(null);
  }, [txRequest.id]);
  const batch = useTransactionBatchEligibility(
    txRequest,
    accountType,
    crossDappBatch,
    review.isValueMalformed,
  );
  const usesEditableNonce =
    transactionNonce.supported &&
    feePaymentToken === "native" &&
    !review.forceInclusion;
  const refill = useRefillChoice(txRequest, !!rescueAccount || review.forceInclusion || review.isValueMalformed, feePaymentToken, review.gasOverrides);
  const actions = useTransactionActions({
    gasTankQuoteId: refill.quoteId,
    txRequest,
    accountType,
    canSendImpersonatedTransaction,
    isInSidePanel,
    isErc7715PermissionRevoke,
    is7702Revoke,
    is7702SetDelegate,
    decodedFunctionName,
    gasOverrides: review.gasOverrides,
    forceInclusion: review.forceInclusion,
    feePaymentToken,
    feePaymentQuoteId: feePaymentQuote?.quoteId ?? null,
    nonce: usesEditableNonce ? transactionNonce.nonce : null,
    onConfirmed,
    onRejected,
    onBeforeReject,
    onAddedToBatch,
    onRetryReview: () => {
      review.setGasOverrides(null); review.setGasValid(false);
      review.setGasLoading(feePaymentToken === "native");
      review.setSimulationLoading(!review.isValueMalformed && shouldShowTransactionEstimatedChanges(!!delegation7702, !!review.parsedApproval));
      transactionNonce.retry(); setFeePaymentQuote(null);
    },
  });
  const isLedgerWaiting = (isHardwareAccountType(accountType) || accountType === "walletConnect") && actions.state === "submitting";
  const reconnect = accountType === "gridplus" && actions.state === "error" && actions.error === GRIDPLUS_DISCONNECTED && txRequest.accountId;
  const replacementGasError = replacementGasSelectionError(replacement, review.gasOverrides);

  if (actions.state === "forceInclusion" && review.forceInclusionInfo) {
    return (
      <ForceInclusionScreen
        txId={txRequest.id}
        l2ChainId={tx.chainId}
        info={review.forceInclusionInfo}
        onComplete={actions.handleForceInclusionComplete}
        onError={actions.handleForceInclusionError}
      />
    );
  }
  if (actions.state === "sent") return <TransactionSentScreen />;

  const screenTitle = replacement
    ? replacement.kind === "cancel"
      ? "Cancel transaction"
      : "Speed up transaction"
    : isPrivacyShield
      ? "Review shield"
      : isPrivacyDirectUnshield
        ? "Review unshield"
    : is7702Revoke
    ? "Revoke smart account"
    : is7702SetDelegate
      ? "Set smart account"
      : review.parsedApproval
        ? "Token approval"
        : "Transaction request";
  const reviewLoading = actions.isRetrying || review.simulationLoading ||
    (!review.isValueMalformed && feePaymentToken === "native" && review.gasLoading);
  const confirmDisabledReason = refill.blocked ? (refill.reason ?? "Refresh the Gas Tank quote") : reviewLoading ? "Refreshing transaction review" : actions.isRejecting
    ? "Reject in progress"
    : actions.state === "error"
      ? "Retry the review before confirming"
      : review.isCalldataMalformed
        ? "Calldata is malformed — signing blocked"
        : review.isValueMalformed
          ? "Transaction value is malformed — signing blocked"
          : !review.splitState.ready
            ? review.splitState.label || "Waiting for prior transaction to land"
            : usesEditableNonce && transactionNonce.loading
              ? "Loading the address nonce"
            : usesEditableNonce && !transactionNonce.valid
              ? transactionNonce.error || "Set a valid address nonce"
            : replacementGasError
              ? replacementGasError
            : feePaymentToken === "native" && !review.gasValid
              ? "Set a valid gas fee — fee fields can't be empty / max fee must cover base + priority"
              : feePaymentToken !== "native" && !feePaymentQuote?.quoteId
                ? "Waiting for a bounded fee-token quote"
              : null;
  const decodedActionFallback = replacement?.kind === "cancel"
    ? "Cancel pending transaction"
    : getDecodedActionFallback({
        clearSigningStatus: review.clearSigningStatus,
        decodedFunctionName,
        hasSpecializedSummary: Boolean(
          review.parsedApproval || isErc7715PermissionRevoke,
        ),
      });
  const showEstimatedChanges = shouldShowTransactionEstimatedChanges(
    Boolean(delegation7702), Boolean(review.parsedApproval),
  );
  const approvalCleanup = createTransactionApprovalCleanup({
    accountType,
    batchStrategy: batch.batchStrategy,
    replacement: !!replacement,
    privateTransaction: isPrivacyShield || isPrivacyDirectUnshield ||
      !!txRequest.privacyRagequitMeta,
    valueMalformed: review.isValueMalformed,
    addToBatchDisabledReason: batch.addToBatchDisabledReason,
    actionReady: actions.state === "ready",
    canOpenBatch: !!onAddedToBatch,
    txId: txRequest.id,
    onAddedToBatch,
  });
  const rejectButton = (
    <RejectActionButton
      state={actions.state}
      isRejecting={actions.isRejecting}
      isDisabled={actions.isRetrying}
      onReject={actions.handleReject}
    />
  );

  return (
    <>
    <SponsoredConfirmationScreen
      title={screenTitle}
      onBack={onBack}
      trailing={
        <ReviewActions id={txRequest.id}>
          <CopyButton
            label="Copy transaction JSON"
            value={JSON.stringify(
              {
                from: tx.from,
                to: tx.to || null,
                value: review.parsedTxValue.ok
                  ? review.parsedTxValue.wei.toString()
                  : String(tx.value ?? ""),
                data: tx.data || "0x",
                ...(usesEditableNonce && transactionNonce.nonce !== null
                  ? { nonce: transactionNonce.nonce }
                  : {}),
              },
              null, 2,
            )}
          />
        </ReviewActions>
      }
      navigation={
        totalCount > 1 ? (
          <QueueNavigation
            currentIndex={currentIndex}
            totalCount={totalCount}
            stripBg={stripBg}
            stripFg={stripFg}
            onNavigate={onNavigate}
            onRejectAll={onRejectAll}
            isDisabled={isLedgerWaiting || actions.isRetrying}
          />
        ) : undefined
      }
      outcome={
        isPrivacyShield ? (
          <PrivacyShieldTransactionOutcome txRequest={txRequest} />
        ) : <TransactionOutcome compact={!!rescueAccount && !txRequest.trustedInternal}
          txRequest={txRequest}
          iconChipBg={iconChipBg}
          isInternalWalletChan={metadata.isInternalWalletChan}
          originHostname={metadata.originHostname}
          originInitials={metadata.originInitials}
        />
      }
      financialImpact={
        showEstimatedChanges ? (
          <TransactionFinancialImpact
            key={actions.retryRevision}
            onSimulationLoadingChange={review.setSimulationLoading}
            txRequest={txRequest}
            isValueMalformed={review.isValueMalformed}
            deploymentNonce={!tx.to && usesEditableNonce ? transactionNonce.nonce : undefined}
            onRevertedChange={review.setSimulationReverted}
            onSimulationUnavailableChange={review.setSimulationUnavailable}
            approvalCleanup={approvalCleanup}
          />
        ) : undefined
      }
      financialImpactTitle={
        showEstimatedChanges ? (
          <EstimatedChangesHeading
            chainId={txRequest.tx.chainId}
            chainName={resolvedChainName}
          />
        ) : undefined
      }
      context={
        isPrivacyShield ? (
          <PrivacyShieldRequestContext />
        ) : <TransactionContext
          txRequest={txRequest}
          actionLabel={decodedActionFallback}
          explorer={explorer}
          nativeSymbol={metadata.nativeSymbol}
          nativePriceUsd={review.nativePriceUsd}
          toLabels={metadata.toLabels}
          delegateLabels={metadata.delegateLabels}
          resolvedToName={metadata.resolvedToName}
          parsedApproval={review.parsedApproval}
          isValueZero={review.isValueZero}
          isValueMalformed={review.isValueMalformed}
          calldataValidation={review.calldataValidation}
          clearSigningEligible={review.clearSigningEligible}
          simulationReverted={review.simulationReverted}
          requestState={isLedgerWaiting ? "ready" : actions.state}
          gasValid={review.gasValid && !replacementGasError}
          splitState={review.splitState}
          onClearSigningResolved={(matched) =>
            review.setClearSigningStatus(matched ? "matched" : "absent")
          }
          isReadOnly={isLedgerWaiting || actions.isRetrying || !!replacement}
        />
      }
      contextHeaderAction={!showEstimatedChanges ? <RequestChainContext chainId={tx.chainId} chainName={resolvedChainName} /> : undefined}
      advancedDetails={
        <AdvancedDetails
          txRequest={txRequest}
          clearSigningStatus={review.clearSigningStatus}
          clearSigningMatched={review.clearSigningMatched}
          parsedApproval={review.parsedApproval}
          isErc7715PermissionRevoke={isErc7715PermissionRevoke}
          canBatchAccount={!rescueAccount && batch.canBatchAccount}
          addToBatchDisabledReason={batch.addToBatchDisabledReason}
          isAddingToBatch={actions.isAddingToBatch}
          batchedCount={batch.batchedCount}
          forceInclusion={review.forceInclusion}
          forceInclusionInfo={rescueAccount ? null : review.forceInclusionInfo}
          onFunctionName={setDecodedFunctionName}
          onAddToBatch={actions.handleAddToBatch}
          onForceInclusionChange={review.setForceInclusion}
          isReadOnly={actions.state === "submitting" || actions.isRejecting || actions.isRetrying}
          feePaymentToken={feePaymentToken}
          feePaymentQuote={feePaymentQuote}
          showTransactionNonce={!rescueAccount && usesEditableNonce}
          transactionNonce={transactionNonce.value}
          transactionNonceLoading={transactionNonce.loading}
          transactionNonceError={transactionNonce.error}
          transactionNonceReadOnly={!!replacement}
          onTransactionNonceChange={transactionNonce.setValue}
          onTransactionNonceRetry={transactionNonce.retry}
        />
      }
      actionSummary={!rescueAccount && <FeeFundingContext.Provider value={refill.funding}><TransactionDecisionSummary
          key={actions.retryRevision}
          gasLoading={review.gasLoading}
          onGasLoadingChange={review.setGasLoading}
          txRequest={txRequest}
          accountType={accountType}
          gasEstimateKey={review.gasEstimateKey}
          forceInclusion={review.forceInclusion}
          forceInclusionInfo={rescueAccount ? null : review.forceInclusionInfo}
          destinationChainName={resolvedChainName}
          isValueMalformed={review.isValueMalformed}
          lockNativeFeePayment={!!replacement}
          replacementGasError={review.gasOverrides ? replacementGasError : null}
          onGasOverrides={review.setGasOverrides}
          onGasValidityChange={review.setGasValid}
          isReadOnly={actions.state === "submitting" || actions.isRejecting || actions.isRetrying}
          feePaymentToken={feePaymentToken}
          feePaymentQuote={feePaymentQuote}
          onFeePaymentTokenChange={setFeePaymentToken}
          onFeePaymentQuoteChange={setFeePaymentQuote}
        /></FeeFundingContext.Provider>
      }
      actionNotice={!reconnect && (actions.walletRejected || actions.error || review.simulationUnavailable || accountType === "impersonator" || isLedgerWaiting) ?
        <TransactionActionNotice actions={actions} accountType={accountType} simulationUnavailable={review.simulationUnavailable}
          canSendImpersonatedTransaction={canSendImpersonatedTransaction} hardwareWaiting={isLedgerWaiting} /> : undefined}
      sponsorship={rescueAccount && {
        onBusyChange: actions.setSponsorBusy,
        source: rescueAccount, chainId: tx.chainId, target: requestTarget(txRequest), onSubmitted: onConfirmed,
        allowForward: !txRequest.trustedInternal, simulationReverted: review.simulationReverted,
        functionName: decodedFunctionName,
        disabled: review.isValueMalformed || review.isCalldataMalformed || !review.splitState.ready ||
          actions.isRejecting || actions.isRetrying || review.simulationLoading || actions.state !== "ready",
      }}
      submissionLabel={accountType !== "walletConnect" && actions.state === "submitting" ? "Submitting transaction…" : undefined}
      confirmAction={reconnect ? <GridPlusReconnect key={txRequest.id} accountId={reconnect}
        onRecovered={() => void actions.handleRetry()} /> : <TransactionPrimaryAction actions={actions} accountType={accountType}
        canSendImpersonatedTransaction={canSendImpersonatedTransaction} rejectButton={rejectButton}
        disabledReason={confirmDisabledReason} simulationReverted={review.simulationReverted}
        reviewLoading={reviewLoading} waitingForLedger={isLedgerWaiting} replacement={replacement} />}
      rejectAction={
        accountType === "impersonator" && !canSendImpersonatedTransaction
          ? undefined
          : rejectButton
      }
    />
      {accountType === "walletConnect" && actions.disconnected === txRequest.id && (
        <WalletConnectReconnectModal key={txRequest.id} request={txRequest} onClose={actions.closeReconnect} />
      )}
    </>
  );
}

export default memo(TransactionConfirmation);
