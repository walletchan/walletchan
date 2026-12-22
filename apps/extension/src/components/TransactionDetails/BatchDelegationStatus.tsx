import { Text } from "@chakra-ui/react";
import { useEffect, useState } from "react";
import type { CompletedTransaction } from "@/chrome/txHistoryStorage";
import type { DelegationStatusResponse, DelegationStatusFailure } from "@/chrome/delegation/types";
import { looksLikeErc7821SelfBatch } from "@/lib/erc7821Decode";

export function BatchDelegationStatus({ tx }: { tx: CompletedTransaction }) {
  const { accountId, chainId } = tx;
  const reverted = tx.accountType === "gridplus" && tx.status === "failed" &&
    !!tx.txHash && tx.error === "Transaction reverted onchain" && looksLikeErc7821SelfBatch(tx.tx);
  const [active, setActive] = useState<boolean>();
  useEffect(() => {
    if (!reverted || !accountId) return;
    let cancelled = false;
    chrome.runtime.sendMessage({ type: "getDelegationStatus", accountId, chainId },
      (result?: DelegationStatusResponse | DelegationStatusFailure) => {
        if (!chrome.runtime.lastError && !cancelled && result?.success) setActive(!!result.onchainDelegate);
      });
    return () => { cancelled = true; };
  }, [accountId, chainId, reverted]);
  if (!reverted || active === false) return null;
  return (
    <Text fontSize="xs" color="fg.secondary">
      Delegation {active ? "is" : "may still be"} active on {tx.chainName}.
      {" "}Check or revoke it in Account settings → Smart account.
    </Text>
  );
}
