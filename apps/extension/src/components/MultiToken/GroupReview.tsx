import { useLayoutEffect, useState } from "react";
import { Box, Checkbox, HStack, Link, Text, VStack } from "@chakra-ui/react";
import { ExternalLinkIcon } from "@chakra-ui/icons";
import { formatUnits } from "viem";
import { WALLETCHAN_OFFICIAL_DELEGATE } from "@/chrome/feePayment/constants";
import type { GroupFees } from "./GroupGas";
import { BatchCallsList } from "@/components/BatchCallsList";
import { TransactionsDisclosure } from "../Swap/TransactionsDisclosure";
import SmartAccountSetupBanner from "@/components/SmartAccountSetupBanner";
import ChainIcon from "@/components/ChainIcon";
import { InlineDisclosure } from "@/components/ui";
import { useRecipientAddressKind } from "@/hooks/useRecipientAddressKind";
import { useNetworks } from "@/contexts/NetworksContext";
import { getResolvedChainById } from "@/lib/chains";
import { SwapCallSummary } from "./SwapCallSummary";
import { units, type Group } from "./model";
import type { Review } from "./prepare";

export type RecipientStatus = "checking" | "consent" | "ready";

export function GroupReview({ group, review, fees, busy, sponsored, onRecipientChange }: {
  group: Group;
  sponsored?: boolean;
  fees?: GroupFees;
  review: Review;
  busy: boolean;
  onRecipientChange: (id: number, status: RecipientStatus) => void;
}) {
  const { chainId, chainName, batchTx, delegation, transactions, legs } = group;
  const { output, recipient } = review;
  const [expanded, setExpanded] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const { kind, error } = useRecipientAddressKind(recipient, chainId);
  const { networksInfo } = useNetworks();
  const chain = getResolvedChainById(chainId, networksInfo);
  const tokenPaid = fees?.feePaymentToken === "token";
  const delegate = tokenPaid
    ? fees.needsAuthorization ? WALLETCHAN_OFFICIAL_DELEGATE : undefined
    : delegation?.needsAuth ? delegation.delegate : undefined;
  const value = transactions.reduce((sum, { tx }) => sum + BigInt(tx.value), 0n);
  const bridgeFee = output && chainId !== output.chainId
    ? value - legs.reduce((sum, { token, amount }) => token.contractAddress === "native"
      ? sum + units(amount, token.decimals) : sum, 0n) : 0n;
  useLayoutEffect(() => {
    if (recipient) onRecipientChange(chainId, !kind ? "checking" : kind === "contract" && !accepted ? "consent" : "ready");
  }, [chainId, recipient, kind, accepted, onRecipientChange]);
  const count = transactions.length;
  const execution = batchTx ? count + " calls in 1 batch" : count === 1 ? "1 transaction" : count + " transactions";
  const routes = [...new Set(transactions.flatMap(entry => entry.bridge?.routeName ?? []))];
  const details = (
    <>
      {!sponsored && recipient && chain?.explorer && (
        <Link href={chain.explorer.replace(/\/$/, "") + "/address/" + recipient} isExternal
          display="inline-block" mb={2} px={2} color="accent.secondary" fontSize="sm">
          View recipient on {chainName} <ExternalLinkIcon />
        </Link>
      )}
      <BatchCallsList
        chainId={chainId}
        calls={transactions.map(({ tx }) => ({
          to: tx.to as `0x${string}`, data: tx.data as `0x${string}`, value: tx.value as `0x${string}`,
        }))}
        callSummaries={output ? legs.flatMap(leg => leg.transactions.map(entry =>
          entry.swapMeta ? <SwapCallSummary leg={leg} output={output} /> : null
        )) : undefined}
      />
    </>
  );
  return (
    <VStack align="stretch" spacing={1}>
      {review.groups.length === 1 ? (
        <TransactionsDisclosure isBatched={!!batchTx || tokenPaid || !!sponsored} unmountOnExit autoScrollOnOpen>
          {details}
        </TransactionsDisclosure>
      ) : (
        <InlineDisclosure autoScrollOnOpen open={expanded} onOpenChange={setExpanded}
          label={<HStack as="span" spacing={2}>
            <ChainIcon chainId={chainId} chainName={chainName} size="18px" withChip />
            <Text as="span" minW={0}>{chainName}</Text>
          </HStack>}
          meta={execution}>
          {expanded && details}
        </InlineDisclosure>
      )}
      {output && chainId !== output.chainId && <HStack px={2} fontSize="xs" justify="space-between" overflowWrap="anywhere">
        <Text color="fg.secondary">Bridge via {routes.join(", ") || "Socket"}</Text>
        {bridgeFee > 0n && <Text>Fee · {formatUnits(bridgeFee, 18)} {chain?.nativeCurrency.symbol}</Text>}
      </HStack>}
      {recipient && !kind && <Text fontSize="xs" color={error ? "status.error.emphasis" : "fg.secondary"}>
        {error ? "Couldn’t verify recipient. Go back and retry." : "Checking recipient…"}
      </Text>}
      {kind === "contract" && (
        <Box px={2} data-review-consent={chainId}>
          <Text fontSize="xs" color="status.warning.emphasis" mb={1}>
            Contract recipient · Unsupported transfers may be lost.
          </Text>
          <Checkbox isChecked={accepted} isDisabled={busy} onChange={(e) => setAccepted(e.target.checked)}>
            <Text fontSize="sm">I verified this contract can receive these tokens on {chainName}.</Text>
          </Checkbox>
        </Box>
      )}
      {delegate && <SmartAccountSetupBanner delegate={delegate} onchainDelegate={delegation?.onchainDelegate ?? null}
        explorerUrl={chain?.explorer ?? ""} />}
    </VStack>
  );
}
