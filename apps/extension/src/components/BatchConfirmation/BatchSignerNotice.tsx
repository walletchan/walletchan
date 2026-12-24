import { useEffect, useState } from "react";
import { WalletConnectStatus } from "@/components/RequestConfirmation/WalletConnectStatus";
import { Text } from "@chakra-ui/react";
import type { PendingBatchTxRequest } from "@/chrome/erc5792Types";
import { ViewOnlySigningNotice } from "@/components/shared/ViewOnlySigningNotice";

export function BatchSignerNotice({ request, submitting }: { request: PendingBatchTxRequest; submitting: boolean }) {
  const [step, setStep] = useState(1);
  useEffect(() => {
    setStep(1);
    if (!submitting || request.remoteMode !== "sequential") return;
    const listener = (event: { type?: string; id?: string; step?: number }) => {
      if (event.type === "remoteBatchProgress" && event.id === request.id && event.step) setStep(event.step);
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, [request.id, request.remoteMode, submitting]);
  if (submitting) return <WalletConnectStatus message={request.remoteMode === "sequential"
    ? `Call ${step} of ${request.params.calls.length} · Check your connected wallet` : undefined} />;
  if (request.remoteMode === "sequential") {
    return <Text fontSize="sm">Approve each call in your connected wallet. Earlier calls can succeed even if you reject a later call.</Text>;
  }
  return <Text fontSize="sm">{request.remoteMode === "atomic"
    ? "Approve this atomic batch in your connected wallet."
    : "Approve in your connected wallet. Calls may complete separately."}</Text>;
}

export function batchSignerNotice(request: PendingBatchTxRequest, submitting: boolean,
  remote: boolean, viewOnly: boolean, unsupportedHardware: boolean, rejected = false) {
  if (remote && rejected) return <WalletConnectStatus rejected partial={!!request.remoteCompleted} />;
  if (remote) return <BatchSignerNotice request={request} submitting={submitting} />;
  if (viewOnly) return <ViewOnlySigningNotice />;
  if (unsupportedHardware) return <ViewOnlySigningNotice message="Batch transactions are not supported with this hardware account." />;
  return undefined;
}
