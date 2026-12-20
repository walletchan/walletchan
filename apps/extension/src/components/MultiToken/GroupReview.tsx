import { useEffect, useMemo, useState } from "react";
import { Box, Button, Checkbox, HStack, Text, VStack } from "@chakra-ui/react";
import { ChevronDownIcon, ChevronUpIcon } from "@chakra-ui/icons";
import { formatUnits } from "viem";
import type { GasEstimate } from "@/chrome/gasEstimation";
import { omitOuterValueForEip7702 } from "@/chrome/batchTxHandlers";
import { BatchCallsList } from "@/components/BatchCallsList";
import MultiTxGasEstimateDisplay from "@/components/MultiTxGasEstimateDisplay";
import SmartAccountSetupBanner from "@/components/SmartAccountSetupBanner";
import { RequestChainContext } from "@/components/RequestConfirmation/EstimatedChangesHeading";
import { useRecipientAddressKind } from "@/hooks/useRecipientAddressKind";
import { useNetworks } from "@/contexts/NetworksContext";
import { getResolvedChainById } from "@/lib/chains";
import { formatTokenAmountFromBase } from "@/lib/tokenFormatUtils";
import { assetKey, impact, sharesSymbol, units, type Group } from "./model";
import type { Review } from "./prepare";

export type GroupFees = { valid: boolean; estimates: GasEstimate[] | null };

export function GroupReview({ group, review, busy, onChange }: {
  group: Group;
  review: Review;
  busy: boolean;
  onChange: (id: number, fees: GroupFees) => void;
}) {
  const { chainId, chainName, batchTx, delegation, transactions, legs } = group;
  const { signer, output, recipient } = review;
  const [expanded, setExpanded] = useState(false);
  const [valid, setValid] = useState(false);
  const [estimates, setEstimates] = useState<GasEstimate[] | null>(null);
  const [accepted, setAccepted] = useState(false);
  const { kind, error } = useRecipientAddressKind(recipient, chainId);
  const { networksInfo } = useNetworks();
  const chain = getResolvedChainById(chainId, networksInfo);
  const delegate = delegation?.needsAuth ? delegation.delegate : undefined;
  const gasCalls = useMemo(() => transactions.map(({ tx, origin }) => ({ tx, label: origin })), [transactions]);
  const wrapped = useMemo(() => batchTx ? {
    tx: { ...(delegation ? omitOuterValueForEip7702(batchTx) : batchTx), from: signer.fromAddress, chainId },
    label: "Batch transaction",
  } : undefined, [batchTx, chainId, delegation, signer.fromAddress]);
  const local = signer.accountType === "privateKey" || signer.accountType === "seedPhrase";
  const value = transactions.reduce((sum, { tx }) => sum + BigInt(tx.value), 0n);
  const bridgeFee = output && chainId !== output.chainId
    ? value - legs.reduce((sum, { token, amount }) => token.contractAddress === "native"
      ? sum + units(amount, token.decimals) : sum, 0n) : 0n;
  const insufficient = local && estimates && estimates.length > 0 &&
    value + estimates.reduce((sum, e) => sum + BigInt(e.gasLimit) * BigInt(e.maxFeePerGas), 0n)
      > BigInt(estimates[0].accountBalance);
  const recipientOk = !recipient || (!!kind && (kind !== "contract" || accepted));
  useEffect(() => {
    onChange(chainId, { estimates, valid: valid && recipientOk && !insufficient &&
      (!local || estimates?.length === (batchTx ? 1 : transactions.length)) });
  }, [chainId, estimates, valid, recipientOk, insufficient, onChange, local, batchTx, transactions.length]);
  return (
    <VStack align="stretch" spacing={2} borderTop="1px solid" borderColor="border.subtle" pt={3}>
      <HStack justify="space-between">
        <RequestChainContext chainId={chainId} chainName={chainName} showPreposition={false} />
        <Text fontSize="xs" color="fg.secondary">{batchTx ? "1 batch" :
          transactions.length === 1 ? "1 transaction" : transactions.length + " transactions"}</Text>
      </HStack>
      {legs.map((leg) => {
        const loss = output && leg.quote ? impact(leg, leg.quote.buyAmount, output) : null;
        return (
          <Box key={assetKey(leg.token)}>
            <HStack fontSize="sm" fontWeight="600" justify="space-between" flexWrap="wrap">
              <Text overflowWrap="anywhere">{leg.amount} {leg.token.symbol}</Text>
              {output && leg.quote && <Text color="fg.secondary" overflowWrap="anywhere">
                → {formatTokenAmountFromBase(leg.quote.buyAmount, output.info.decimals)} {output.info.symbol}
              </Text>}
            </HStack>
            {leg.token.contractAddress !== "native" && legs.some((other) => sharesSymbol(leg.token, other.token)) && (
              <Text fontSize="xs" fontFamily="mono" color="fg.secondary" overflowWrap="anywhere">{leg.token.contractAddress}</Text>
            )}
            {loss !== null && loss > 3 && <Text fontSize="xs" color={loss > 10 ? "status.error.emphasis" : "status.warning.emphasis"}>
              {loss.toFixed(1)}% price impact
            </Text>}
          </Box>
        );
      })}
      {output && chainId !== output.chainId && <Text fontSize="xs" color="fg.secondary">
        Via {[...new Set(transactions.flatMap((entry) => entry.bridge?.routeName ?? []))].join(", ") || "Socket"}
      </Text>}
      {bridgeFee > 0n && <Text fontSize="xs">Bridge fee · {formatUnits(bridgeFee, 18)} {chain?.nativeCurrency.symbol}</Text>}
      {recipient && !kind && <Text fontSize="xs" color="fg.secondary">
        {error ? "Couldn’t verify recipient. Go back and retry." : "Checking recipient…"}
      </Text>}
      {kind === "contract" && <Text fontSize="xs" color="status.warning.emphasis">
        Contract recipient · Unsupported transfers may be lost.
      </Text>}
      {kind === "contract" && <Checkbox isChecked={accepted} isDisabled={busy} onChange={(e) => setAccepted(e.target.checked)}>
        <Text fontSize="xs">I verified this contract can receive these tokens on {chainName}.</Text>
      </Checkbox>}
      {delegate && <SmartAccountSetupBanner delegate={delegate} onchainDelegate={delegation?.onchainDelegate ?? null}
        explorerUrl={chain?.explorer ?? ""} />}
      <Button variant="ghost" size="sm" justifyContent="space-between" aria-expanded={expanded}
        rightIcon={expanded ? <ChevronUpIcon /> : <ChevronDownIcon />} onClick={() => setExpanded(!expanded)}>
        {transactions.length === 1 ? "Transaction details" : "View " + transactions.length + " calls"}
      </Button>
      {expanded && <BatchCallsList chainId={chainId} calls={transactions.map(({ tx }) => ({
        to: tx.to as `0x${string}`, data: tx.data as `0x${string}`, value: tx.value as `0x${string}`,
      }))} />}
      <MultiTxGasEstimateDisplay transactions={gasCalls} batchedTx={wrapped} isNonAtomic={!batchTx}
        accountType={signer.accountType} eip7702Delegate={delegate} isReadOnly={busy}
        onValidityChange={setValid} onGasEstimates={setEstimates} />
      {insufficient && <Text fontSize="xs" color="status.error.emphasis">Leave more {chain?.nativeCurrency.symbol} for gas.</Text>}
    </VStack>
  );
}
