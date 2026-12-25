import { getChainConfig } from "@/constants/chainConfig";
import type { Account } from "@/chrome/types";
import { LabeledAddressPopover } from "@/components/shared/LabeledAddressPopover";
import { useAddressContactLabelMap } from "@/hooks/useAddressContacts";
import { truncateAddress } from "@/lib/addressUtils";
import type { Entry } from "./TankOverview";

export type TankRow = {
  id: string; status: string; recipient: string; amount: string; txHash?: string; fee?: string;
  broadcastUncertain?: boolean;
  chainId?: number; nativeAmount?: string; baseGas?: string; relayFee?: string; kind?: "refill" | "direct" | "swap" | "bridge"; sourceHash?: string; sourceChainId?: number;
  refund?: Entry["refund"]; refundHash?: string; refundReported?: boolean;
  source?: string; sourceToken?: string; sourceLogo?: string | null; createdAt?: number; refunded?: boolean; refundUsdc?: string;
};
export const isPending = (row: TankRow) => ["pending", "processing"].includes(row.status);

export function useTankEntries(rows: TankRow[], accounts: Account[]): Entry[] {
  const labels = useAddressContactLabelMap();
  return rows.map(row => {
    const address = row.recipient.toLowerCase();
    const wallet = accounts.find(a => a.address.toLowerCase() === address);
    const account = labels.get(address) || wallet?.displayName ||
      truncateAddress(row.recipient);
    const chain = row.kind === "refill" && row.chainId ? getChainConfig(row.chainId) : undefined;
    const partyChainId = chain ? row.chainId! : row.sourceChainId ?? 8453;
    const recipient = !row.kind || !!chain;
    const party = <LabeledAddressPopover address={row.recipient} account={wallet}
      label={account} contextLabel={recipient ? "recipient" : "sender"} showFallbackAvatar chainId={partyChainId}
      explorer={getChainConfig(partyChainId).explorer} maxW="100%" />;
    const date = new Date(row.createdAt ?? Date.now());
    return { id: row.id, account, hash: row.txHash, fee: row.fee,
      time: date.toDateString() === new Date().toDateString() ? date.toLocaleTimeString([], {hour:"2-digit", minute:"2-digit"}) :
        date.toLocaleDateString([], {month:"short", day:"numeric"}),
      pending: row.broadcastUncertain ? "verifying" : isPending(row) ? (row.kind === "refill" ? "direct" : row.kind ?? "direct") : undefined,
      gas: chain ? {chainId:row.chainId!, network:chain.name, icon:chain.icon,
        eth:row.nativeAmount!, fee:Number(row.relayFee), baseGas:row.baseGas, refundUsdc:row.refundUsdc, destinationHash:row.txHash} : undefined,
      refund:row.refund, refundHash:row.refundHash,
      outcome: row.refundReported ? "Refund reported" : row.refunded ? "Refunded" : isPending(row) || row.status === "success" ? undefined : "Failed",
      delta: row.kind === "refill" ? -(Number(row.amount)+Number(row.relayFee)+Number(row.baseGas ?? 0)) : row.kind ? Number(row.amount) : -(Number(row.amount) + Number(row.fee ?? 0) / 1e6),
      received: row.kind ? row.amount : undefined, withdrawn: row.kind ? undefined : row.amount,
      payer: !recipient ? party : undefined,
      source: row.source, sourceToken: row.sourceToken, sourceLogo: row.sourceLogo,
      sourceHash: row.sourceHash, sourceChainId: row.sourceChainId,
      destination: party,
    };
  });
}
