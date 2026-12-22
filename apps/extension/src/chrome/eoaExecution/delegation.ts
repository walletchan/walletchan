import { bumpGasForEip7702Auth } from "../gasEstimation";
import type { Delegation7702Meta } from "../delegation/types";
import type { CustomChainMeta, TransactionRequest } from "../localSigning/types";
import { eoaExecutionSigner, type EoaSigningMaterial } from "./signer";

/** Explicit Set/Revoke shares the exact same preparation across local and device signers. */
export async function prepareDelegationTransaction(material: EoaSigningMaterial, tx: TransactionRequest & { nonce: number },
  meta: Delegation7702Meta | undefined, rpcUrl?: string, customChainMeta?: CustomChainMeta): Promise<TransactionRequest & { nonce: number }> {
  if (!meta) return tx;
  const gas = `0x${bumpGasForEip7702Auth(tx.chainId, BigInt(tx.gas || 0), 1).toString(16)}`;
  const authorization = await eoaExecutionSigner(material).signAuthorization({ contractAddress: meta.targetDelegate,
    chainId: tx.chainId, nonce: tx.nonce + 1, rpcUrl, customChainMeta });
  return { ...tx, gas,
    type: "eip7702", authorizationList: [authorization] };
}
