import type { Hex, SignedAuthorization } from "viem";
import { getOnchainDelegate } from "../../utils/delegationResolution";
import { assertAutomaticEip7702AuthorizationAllowed } from "../delegatedAuthorityPolicy";
import type { CustomChainMeta } from "../localSigning/types";
import type { EoaExecutionSigner } from "./signer";

/** Shared self-executed batch setup. Custom delegation is never installed implicitly. */
export async function prepareAtomicAuthorization(input: {
  signer: EoaExecutionSigner; address: Hex; chainId: number; txNonce: number; delegate: Hex;
  needsAuthorization: boolean; reviewed?: boolean; rpcUrl?: string; customChainMeta?: CustomChainMeta;
}): Promise<{ authorizationList?: readonly SignedAuthorization[]; needsAuthorization: boolean }> {
  let needsAuthorization = input.needsAuthorization;
  if (!input.reviewed && !needsAuthorization && input.rpcUrl) {
    try {
      const onchain = await getOnchainDelegate(input.rpcUrl, input.chainId, input.address);
      needsAuthorization = !onchain || onchain.toLowerCase() !== input.delegate.toLowerCase();
    } catch { needsAuthorization = true; }
  }
  if (!needsAuthorization) return { needsAuthorization: false };
  assertAutomaticEip7702AuthorizationAllowed(input.delegate);
  const authorization = await input.signer.signAuthorization({ contractAddress: input.delegate,
    chainId: input.chainId, nonce: input.txNonce + 1, rpcUrl: input.rpcUrl, customChainMeta: input.customChainMeta });
  return { authorizationList: [authorization], needsAuthorization: true };
}

export async function assertAtomicDelegateCurrent(rpcUrl: string | undefined, chainId: number, address: Hex, delegate: Hex): Promise<void> {
  if (!rpcUrl || (await getOnchainDelegate(rpcUrl, chainId, address))?.toLowerCase() !== delegate.toLowerCase()) {
    throw new Error("Delegation changed during signing. Review the batch again.");
  }
}
