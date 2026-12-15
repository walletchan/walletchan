import { Text } from "@chakra-ui/react";
import { memo } from "react";
import { useNetworks } from "@/contexts/NetworksContext";
import { getResolvedChainById } from "@/lib/chains";
import { AssetChangesPanel } from "./AssetChangesPanel";
import type { AssetChangesDisplayProps } from "./types";
import { useAssetChangesSimulation } from "./useAssetChangesSimulation";

function AssetChangesDisplay(props: AssetChangesDisplayProps) {
  const { txRequest } = props;
  const { networksInfo } = useNetworks();
  const explorerUrl =
    getResolvedChainById(txRequest.tx.chainId, networksInfo)?.explorer ?? "";
  const residualApprovalRequest =
    props.residualApprovalRequest ??
    (!props.batchCalls && txRequest.tx.to
      ? { family: "transaction" as const, requestId: txRequest.id }
      : undefined);
  const { loading, result } = useAssetChangesSimulation({
    ...props,
    residualApprovalRequest,
  });

  return (
    <>
      <AssetChangesPanel
        chainId={txRequest.tx.chainId}
        explorerUrl={explorerUrl}
        loading={loading}
        result={result}
        embedded={props.embedded}
        approvalCleanup={props.approvalCleanup}
      />
      {result?.deploymentOriginChanged && (
        <Text color="text.secondary" fontSize="xs" py={2}>
          At nonce zero, the simulator uses a different tx.origin. Constructors
          that check it may behave differently.
        </Text>
      )}
    </>
  );
}

export {
  SimulationRevertedBanner,
  SimulationUnavailableBanner,
} from "./SimulationBanners";

export default memo(AssetChangesDisplay);
