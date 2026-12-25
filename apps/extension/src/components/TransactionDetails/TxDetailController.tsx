import { useDetailNote } from "../shared/useDetailNote";
import { useState, useEffect, useCallback, useMemo } from "react";
import { VStack } from "@chakra-ui/react";
import type { CompletedTransaction } from "@/chrome/txHistoryStorage";
import { getChainConfig } from "@/constants/chainConfig";
import { useNetworks } from "@/contexts/NetworksContext";
import {
  getResolvedChainById,
  getStoredNativeCurrencySymbol,
} from "@/lib/chains";
import { useThemedToast } from "@/hooks/useThemedToast";
import { useCachedAvatarMap } from "@/hooks/useCachedAvatarSrc";
import {
  isPrivacyShieldLifecycleState,
} from "@/lib/privacyShieldLifecycle";
import { getBatchSendIdentity } from "@/components/Activity/activityIdentityModel";
import { getHistoryCalls } from "./historyCallModel";
import { getEthShLabels } from "@/lib/ethShLabelsCache";
import TxDetailView, {
  type TxDetailPresentation,
} from "@/components/TxDetailView";
import { ScreenSection } from "@/components/ui";
import RescueSummary from "./RescueSummary";
import { rescueDetails } from "./rescueTransfers";
import AdvancedDetails from "./AdvancedDetails";
import BridgeSummary from "./BridgeSummary";
import ClearSigningSummary from "./ClearSigningSummary";
import DecodedFunctionSummary from "./DecodedFunctionSummary";
import StatusHeader from "./StatusHeader";
import BunkerOwnerRotation from "./BunkerOwnerRotation";
import SwapSummary from "./SwapSummary";
import TransactionMeta from "./TransactionMeta";
import TransactionError from "./TransactionError";
import TransactionImpact from "./TransactionImpact";
import PrivacyShieldDetailSection from "./PrivacyShieldDetailSection";
import { useAssetChangeData } from "./useAssetChangeData";
import { useGasData } from "./useGasData";
import ArbitrumForceInclusionAction from "./ArbitrumForceInclusionAction";
import { BalancePlaceholder, CallsPlaceholder } from "./ReceiptPlaceholders";
import { useReceiptPlaceholders } from "./useReceiptPlaceholders";
import { useResolvedCalldata } from "./useResolvedCalldata";
import PendingTransactionActions from "./PendingTransactionActions";
import { canPrepareTransactionReplacement } from "./transactionReplacementModel";
import { usePendingReplacementActions } from "./usePendingReplacementActions";
import { buildErc20FeeDisplay } from "./feeDisplay";

interface TxDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  tx: CompletedTransaction;
  onUnshield?: () => void;
}

export interface TxDetailControllerProps extends TxDetailModalProps {
  presentation?: TxDetailPresentation;
}

export function TxDetailController({
  isOpen,
  onClose,
  tx,
  onUnshield,
  presentation = "modal",
}: TxDetailControllerProps) {
  const note = useDetailNote(tx.id, tx.note);
  const { networksInfo } = useNetworks();
  const resolvedChain = getResolvedChainById(tx.chainId, networksInfo);
  const config = getChainConfig(tx.chainId);
  const cachedLogoMap = useCachedAvatarMap(
    useMemo(
      () => [
        tx.swapMeta?.sellTokenLogo,
        tx.swapMeta?.buyTokenLogo,
        tx.transferMeta?.tokenLogo,
      ],
      [
        tx.swapMeta?.sellTokenLogo,
        tx.swapMeta?.buyTokenLogo,
        tx.transferMeta?.tokenLogo,
      ],
    ),
  );
  const calldata = useResolvedCalldata(isOpen && !tx.rescueMeta, tx);
  const detailTx = useMemo(
    () => ({ ...tx, tx: { ...tx.tx, data: calldata.data } }),
    [calldata.data, tx],
  );
  const resolveLogo = useCallback(
    (url: string | null | undefined): string | undefined =>
      (url && cachedLogoMap.get(url)) || url || undefined,
    [cachedLogoMap],
  );
  const { from, to, data } = detailTx.tx;
  const batchCalls = useMemo(() => getHistoryCalls({ safeBunkerMeta: tx.safeBunkerMeta, tx: { from, to, data } }),
    [tx.safeBunkerMeta, from, to, data]);
  const hasBatchCalls = !!batchCalls && batchCalls.length > 0;
  const delegationMeta = tx.delegation7702Meta;
  const hasDelegation = !!delegationMeta;
  const erc7715RevokeMeta = tx.erc7715PermissionRevokeMeta;
  const hasErc7715Revoke = !!erc7715RevokeMeta;
  const clearSignedMeta = hasErc7715Revoke ? undefined : tx.clearSignedMeta;
  const privacyShieldMeta = tx.privacyShieldMeta && isPrivacyShieldLifecycleState(tx.privacyShieldMeta.state) ? tx.privacyShieldMeta : null;
  // Shared eth.sh cache avoids refetching the delegation target label.
  const [delegateLabels, setDelegateLabels] = useState<string[]>([]);
  useEffect(() => {
    if (!isOpen || !delegationMeta || delegationMeta.kind === "revoke") {
      setDelegateLabels([]);
      return;
    }
    let cancelled = false;
    getEthShLabels(delegationMeta.targetDelegate, tx.chainId).then((labels) => {
      if (cancelled) return;
      setDelegateLabels(labels);
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, delegationMeta, tx.chainId]);
  // When the modal already has a hero summary that answers "what did this
  // tx do?", the raw From/To/Value/Calldata rows are power-user details so
  // we default them collapsed. Hero sources, in priority order:
  //   - clear-signed, permission revoke or batch call summary
  const hasHero =
    !!tx.sponsoredMeta?.forwarding || !!clearSignedMeta ||
    hasErc7715Revoke ||
    hasBatchCalls ||
    hasDelegation ||
    !!tx.swapMeta ||
    !!tx.bridge ||
    !!privacyShieldMeta;
  const [errorExpanded, setErrorExpanded] = useState(false);
  const semanticFunctionName = tx.safeDeploymentMeta ? "Deploy Safe Bunker" : tx.safeExecutionMeta ? `Execute Safe Tx #${tx.safeExecutionMeta.nonce}` : tx.safeBunkerMeta?.kind === "recovery" ? "Owner rotation" : tx.functionName;
  const [decodedFunctionName, setDecodedFunctionName] = useState(semanticFunctionName);
  useEffect(() => {
    setDecodedFunctionName(semanticFunctionName);
  }, [semanticFunctionName, tx.id]);
  const handleDecodedFunctionName = useCallback((name: string) => {
    if (!tx.safeDeploymentMeta && !tx.safeExecutionMeta && tx.safeBunkerMeta?.kind !== "recovery") setDecodedFunctionName((current) => (current === name ? current : name));
  }, [tx.safeDeploymentMeta, tx.safeExecutionMeta, tx.safeBunkerMeta?.kind]);
  const [isRebroadcasting, setIsRebroadcasting] = useState(false);
  const {
    sourceAssetChanges: observedChanges,
    destinationAssetChanges,
    formatTokenAmountUsd,
    formatWeiUsd,
    feeTokenMetadata,
    feeTokenUsd,
  } = useAssetChangeData({ isOpen, tx });
  const { changes: sourceAssetChanges, summary } = rescueDetails(tx, observedChanges);
  const feeLogoMap = useCachedAvatarMap(
    useMemo(() => [feeTokenMetadata?.logoUrl], [feeTokenMetadata?.logoUrl]),
  );
  const toast = useThemedToast();
  const replacementActions = usePendingReplacementActions(tx.id);
  const canReplace = canPrepareTransactionReplacement(tx);

  const canRebroadcast = !tx.rescueMeta && !tx.sponsoredMeta &&
    (tx.status === "failed" || tx.status === "dropped") &&
    !!tx.error &&
    tx.error.toLowerCase().includes("dropped from the mempool") &&
    !!tx.tx.to && (!tx.calldataSelector || !!calldata.data);
  const handleRebroadcast = async () => {
    if (!tx.tx.to) return;
    setIsRebroadcasting(true);
    try {
      const result = await new Promise<{ success: boolean; error?: string }>(
        (resolve) => {
          chrome.runtime.sendMessage(
            {
              type: "initiateTransfer",
              tx: {
                from: tx.tx.from,
                to: tx.tx.to,
                data: calldata.data,
                value: tx.tx.value,
                chainId: tx.tx.chainId,
              },
              chainName: tx.chainName,
            },
            resolve,
          );
        },
      );
      if (result.success) {
        onClose();
      } else {
        toast({
          title: "Rebroadcast failed",
          description: result.error || "Could not create a new transaction request",
          status: "error",
        });
      }
    } catch (e) {
      toast({
        title: "Rebroadcast failed",
        description: e instanceof Error ? e.message : "Unknown error",
        status: "error",
      });
    } finally {
      setIsRebroadcasting(false);
    }
  };

  // Native currency symbol — fast for hardcoded chains, async for custom
  const [nativeSym, setNativeSym] = useState(
    resolvedChain?.nativeCurrency.symbol ?? "ETH",
  );
  useEffect(() => {
    if (resolvedChain?.nativeCurrency.symbol) {
      setNativeSym(resolvedChain.nativeCurrency.symbol);
      return;
    }
    getStoredNativeCurrencySymbol(tx.chainId).then(setNativeSym).catch(() => {});
  }, [resolvedChain, tx.chainId]);

  const {
    gasData,
    isL2,
    txFee,
    gasUsagePercent,
    setGas,
    setMaxFee,
    setPriority,
    setGasPrice,
    hasSetGasParams,
    estimatedMaxCost: gasEstimate,
  } = useGasData({ isOpen, tx });
  const estimatedMaxCost = tx.gasTank?.expired || tx.gasTank?.stage === "failed" || tx.gasTank?.stage === "paused" ? undefined : gasEstimate;

  // Resolve explorer: hardcoded chain config first, then custom chain in networksInfo
  const explorerBase = resolvedChain?.explorer || config.explorer || "";

  const handleViewOnExplorer = () => {
    if (tx.txHash && explorerBase) {
      const hash = tx.txHash.match(/0x[a-fA-F0-9]{64}/)?.[0];
      if (hash) {
        chrome.tabs.create({ url: `${explorerBase}/tx/${hash}` });
      }
    }
  };

  const displayTimestamp = tx.completedAt ?? tx.createdAt;
  const hasBalanceChanges = Boolean(
    (sourceAssetChanges && !(tx.bridge && tx.swapMeta)) ||
      (destinationAssetChanges && tx.bridge && !tx.swapMeta),
  );
  const preview = useReceiptPlaceholders(tx, hasBalanceChanges);
  const waitingForCalls = !hasBatchCalls && !!preview.calls && !calldata.data && !calldata.error &&
    (tx.status === "processing" || !!tx.txHash) && !tx.detailsIncomplete;
  const hasStructuredSummary = Boolean(
    clearSignedMeta || hasErc7715Revoke || hasBatchCalls || hasDelegation,
  );
  const hasSwapSummary = Boolean(tx.swapMeta && !tx.bridge && !hasBatchCalls);
  const hasGenericSummary = !tx.rescueMeta && !hasStructuredSummary && !hasSwapSummary;
  const send = getBatchSendIdentity(tx, nativeSym);
  const genericAction = !detailTx.tx.to
    ? "Deploy contract"
    : (detailTx.tx.data && detailTx.tx.data !== "0x") || tx.calldataSelector
      ? "Contract interaction"
      : "Transaction";
  const chainName = resolvedChain?.name ?? tx.chainName;
  const feeLogoUrl = feeTokenMetadata?.logoUrl;
  const erc20Fee = buildErc20FeeDisplay(
    tx.erc20FeePayment,
    feeTokenMetadata,
    feeLogoUrl ? feeLogoMap.get(feeLogoUrl) ?? feeLogoUrl : undefined,
    feeTokenUsd,
    tx.status === "processing" || tx.status === "pending",
  );

  const actions = canReplace && <PendingTransactionActions preparing={replacementActions.preparing}
    onCancel={() => replacementActions.prepare("cancel")} onSpeedUp={() => replacementActions.prepare("speedUp")} />;

  return (
    <TxDetailView
      presentation={presentation}
      isOpen={isOpen}
      onClose={onClose}
      title="Transaction details" trailing={note.header}
    >
      <VStack spacing={5} align="stretch">
        <StatusHeader
          tx={tx}
          resolvedChain={resolvedChain}
          explorerBase={explorerBase}
          onViewExplorer={handleViewOnExplorer}
        />
        {note.row}
        <BunkerOwnerRotation tx={tx} explorer={explorerBase} />

        {!preview.submitted && actions}

        <PrivacyShieldDetailSection meta={privacyShieldMeta} networkName={chainName} confirmedAt={tx.completedAt} onUnshield={onUnshield} />

        <ArbitrumForceInclusionAction isOpen={isOpen} tx={tx} />

        <TransactionError
          tx={detailTx}
          canRebroadcast={canRebroadcast}
          isRebroadcasting={isRebroadcasting}
          expanded={errorExpanded}
          onToggle={() => setErrorExpanded(!errorExpanded)}
          onRebroadcast={handleRebroadcast}
        />

        {tx.bridge && (
          <ScreenSection title="Bridge route">
            <BridgeSummary
              tx={tx}
              resolvedChain={resolvedChain}
              networksInfo={networksInfo}
              sourceAssetChanges={sourceAssetChanges}
              destinationAssetChanges={destinationAssetChanges}
              nativeSym={nativeSym}
              explorerBase={explorerBase}
              formatUsd={formatTokenAmountUsd}
            />
          </ScreenSection>
        )}

        {summary && <RescueSummary meta={summary} chainId={tx.chainId} explorer={explorerBase} />}
        {!!preview.rows?.length && <BalancePlaceholder rows={preview.rows} />}
        {hasBalanceChanges && (
          <ScreenSection title={tx.sponsoredMeta?.forwarding && tx.status === "success" ? "Other transfers" : "Balance changes"}>
            <TransactionImpact
              tx={tx}
              networksInfo={networksInfo}
              sourceAssetChanges={sourceAssetChanges}
              destinationAssetChanges={destinationAssetChanges}
              nativeSym={nativeSym}
              formatUsd={formatTokenAmountUsd}
            />
          </ScreenSection>
        )}

        {(hasStructuredSummary || hasSwapSummary || hasGenericSummary) && (
          <ScreenSection title="Transaction summary">
            {waitingForCalls && !hasStructuredSummary ? <CallsPlaceholder count={preview.calls!} /> : hasSwapSummary && tx.swapMeta ? (
              <SwapSummary meta={tx.swapMeta} />
            ) : hasStructuredSummary ? (
              <ClearSigningSummary
                tx={tx}
                chainName={chainName}
                explorerBase={explorerBase}
                nativeSym={nativeSym}
                batchCalls={batchCalls}
                delegateLabels={delegateLabels}
                clearSignedMeta={clearSignedMeta}
              />
            ) : (
              <DecodedFunctionSummary
                functionName={send?.action || decodedFunctionName || genericAction}
                contractAddress={tx.tx.to ?? undefined}
                chainId={tx.chainId}
                value={tx.tx.value}
                nativeSymbol={nativeSym}
                valueUsd={formatWeiUsd(tx.tx.value)}
              />
            )}
          </ScreenSection>
        )}

        {preview.submitted && actions}
        <TransactionMeta
          tx={tx}
          nativeSym={nativeSym}
          txFee={txFee}
          estimatedMaxCost={estimatedMaxCost}
          erc20Fee={erc20Fee}
          displayTimestamp={displayTimestamp}
          formatWeiUsd={formatWeiUsd}
        />

        {!tx.rescueMeta && <AdvancedDetails
          tx={detailTx}
          resolveLogo={resolveLogo}
          nativeSym={nativeSym}
          gasData={gasData}
          txFee={txFee}
          gasUsagePercent={gasUsagePercent}
          isL2={isL2}
          setGas={setGas}
          setMaxFee={setMaxFee}
          setPriority={setPriority}
          setGasPrice={setGasPrice}
          hasSetGasParams={hasSetGasParams}
          estimatedMaxCost={estimatedMaxCost}
          erc20Fee={erc20Fee}
          deferDecode={hasBatchCalls || waitingForCalls}
          defaultOpen={!hasHero && !waitingForCalls && !decodedFunctionName}
          formatWeiUsd={formatWeiUsd}
          onFunctionName={handleDecodedFunctionName}
          calldataLoading={calldata.loading}
          calldataError={calldata.error}
          onRetryCalldata={calldata.retry}
        />}
      </VStack>
    </TxDetailView>
  );
}
