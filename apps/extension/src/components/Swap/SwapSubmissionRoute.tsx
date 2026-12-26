import { walletBroadcastsSwap } from "./swapSubmissionModel";
import { RequestChainContext } from "@/components/RequestConfirmation/EstimatedChangesHeading";
import { getChainConfig } from "@/constants/chainConfig";
import { HStack, Text } from "@chakra-ui/react";
import { privateSwapRpc } from "@/constants/swapSubmission";
import { defaultRescueRelay } from "@/chrome/rescue/capabilities";
import { RescueRpcSettings } from "../Rescue/RescueRpcSettings";
import { useNetworks } from "@/contexts/NetworksContext";
import { getResolvedChainById } from "@/lib/chains";
import type { PreparedSwapTxEntry, SwapAccountType, SwapConfirmationProps } from "./swapViewTypes";

export function swapFeeRpc(chainId: number, accountType: SwapAccountType, entries: PreparedSwapTxEntry[], disabled: boolean) {
  const rpc = walletBroadcastsSwap(accountType) && privateSwapRpc(chainId, entries);
  return rpc ? <SwapSubmissionRoute chainId={chainId} disabled={disabled} /> : null;
}

function SwapSubmissionRoute({ chainId, disabled }: { chainId: number; disabled: boolean }) {
  const { networksInfo } = useNetworks();
  const chain = getResolvedChainById(chainId, networksInfo);
  if (!chain) return null;
  return (
    <RescueRpcSettings swap networks={[chainId]} disabled={disabled} route={{
      chainId, relay: chain.swapUseRpc ? "public" : defaultRescueRelay(chainId),
      label: chain.swapUseRpc ? "Public" : "Private",
    }} />
  );
}

export function SwapNetworkRow({ chainId, chainName, bridgeMeta }:
  Pick<SwapConfirmationProps, "chainId" | "chainName" | "bridgeMeta">) {
  return (
    <HStack px={3} py={2} justify="space-between" borderTop="1px solid" borderColor="border.subtle">
      <Text fontSize="xs" color="text.secondary" fontWeight="600">{bridgeMeta ? "Route" : "Network"}</Text>
      <HStack spacing={1.5} flexWrap="wrap" justify="flex-end" minW={0}>
        <RequestChainContext chainId={chainId} chainName={chainName} showPreposition={false} />
        {bridgeMeta && getChainConfig(bridgeMeta.destinationChainId) && (
          <>
            <Text fontSize="xs" fontWeight="900" color="text.secondary">→</Text>
            <RequestChainContext chainId={bridgeMeta.destinationChainId}
              chainName={bridgeMeta.destinationChainName} showPreposition={false} />
          </>
        )}
      </HStack>
    </HStack>
  );
}
