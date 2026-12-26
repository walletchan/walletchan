import { formatUnits } from "viem";
import { parseApproveCalldata } from "@/lib/erc20Approve";
import { parseTransferCalldata } from "@/lib/erc20Transfer";
import { resolveTokenMetadata } from "../tokens/tokenMetadata";
import type { ClearSignedMeta } from "../history/types";
import { resolveCounterpartyLabels } from "./counterparty";

async function resolveAsset(tokenAddress: string, address: string, chainId: number) {
  const [token, counterparty] = await Promise.all([
    resolveTokenMetadata(chainId, tokenAddress).catch(() => null),
    resolveCounterpartyLabels(address, chainId),
  ]);
  if (!token?.symbol || token.decimals === undefined) return null;

  return {
    tokenSymbol: token.symbol,
    tokenDecimals: token.decimals,
    tokenLogo: token.logoUrl ?? null,
    counterparty: address,
    counterpartyLabel: counterparty.label,
    counterpartyEns: counterparty.ens,
    counterpartyEnsChainId: counterparty.ens ? chainId : undefined,
  };
}

export async function buildApproveMeta(
  tokenAddress: string,
  data: string,
  chainId: number,
): Promise<ClearSignedMeta | null> {
  const parsed = parseApproveCalldata(data);
  if (!parsed) return null;
  const asset = await resolveAsset(tokenAddress, parsed.spender, chainId);
  if (!asset) return null;

  return {
    kind: "approve",
    amount:
      parsed.isInfinite || parsed.isRevoke
        ? undefined
        : formatUnits(parsed.amount, asset.tokenDecimals),
    isInfinite: parsed.isInfinite,
    isRevoke: parsed.isRevoke,
    ...asset,
    tokenAddress,
  };
}

export async function buildTransferMeta(
  tokenAddress: string,
  data: string,
  chainId: number,
): Promise<ClearSignedMeta | null> {
  const parsed = parseTransferCalldata(data);
  if (!parsed) return null;
  const asset = await resolveAsset(tokenAddress, parsed.recipient, chainId);
  if (!asset) return null;

  return {
    kind: "transfer",
    amount: formatUnits(parsed.amount, asset.tokenDecimals),
    ...asset,
    tokenAddress,
  };
}

export async function buildNativeSendMeta(
  to: string,
  value: string,
  chainId: number,
): Promise<ClearSignedMeta | null> {
  let amountWei: bigint;
  try {
    amountWei = BigInt(value);
  } catch {
    return null;
  }
  if (amountWei === 0n) return null;

  const asset = await resolveAsset("native", to, chainId);
  if (!asset) return null;

  return {
    kind: "nativeSend",
    amount: formatUnits(amountWei, asset.tokenDecimals),
    ...asset,
  };
}
