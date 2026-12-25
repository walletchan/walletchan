import { estimatedRows, ReceiptLayoutContext } from "@/app/receiptLayout";
import { memo, useContext, useLayoutEffect } from "react";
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

  const layout = useContext(ReceiptLayoutContext);
  useLayoutEffect(() => {
    if (!layout || layout.id !== txRequest.id) return;
    layout.chainId = txRequest.tx.chainId;
    layout.calls = props.batchCalls?.length;
    layout.rows = estimatedRows(loading ? null : result);
  }, [layout, txRequest.id, txRequest.tx.chainId, props.batchCalls?.length, loading, result]);

  return (
    <AssetChangesPanel
      chainId={txRequest.tx.chainId}
      explorerUrl={explorerUrl}
      loading={loading}
      result={result}
      embedded={props.embedded}
      approvalCleanup={props.approvalCleanup}
    />
  );
}

export {
  SimulationRevertedBanner,
  SimulationUnavailableBanner,
} from "./SimulationBanners";

export default memo(AssetChangesDisplay);
