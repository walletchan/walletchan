import type { SwapRoute } from "@/constants/swapSubmission";
/** Signing mechanism only. Callers retain request authorization and effect ownership. */
import { captureGridPlus7702Guard, gridPlusTransactionRequires7702 } from "../gridplus/executionPolicy";
import type { Hex, SignedAuthorization } from "viem";
import { signAndBroadcastTransaction, signEip7702Authorization, signTypedData } from "../localSigner";
import { gridPlusSigningEpoch } from "../gridplus/repository";
import { ensureGridPlusSigningSession, withGridPlusClient } from "../gridplus/client";
import type { Account } from "../types";
import type { BeforeLocalTransactionBroadcast, CustomChainMeta, SignedTransaction, TransactionRequest } from "../localSigning/types";

/** Device identity checks may await after preparation; source commit runs synchronously last. */
export type BeforeEoaBroadcast = (prepared: Parameters<BeforeLocalTransactionBroadcast>[0]) => Promise<void | (() => void)>;
export interface EoaExecutionSigner {
  assert7702Current?: () => void;
  signTypedData(typedData: object, chainId: number): Promise<Hex>;
  signAuthorization(input: { contractAddress: Hex; chainId: number; nonce: number; rpcUrl?: string; customChainMeta?: CustomChainMeta }): Promise<SignedAuthorization>;
  signAndBroadcast(tx: TransactionRequest, rpcUrl?: string, customChainMeta?: CustomChainMeta, beforeBroadcast?: BeforeEoaBroadcast, swapRoute?: SwapRoute): Promise<SignedTransaction>;
}
/** Existing internal callers may supply a local key without changing their lifecycle. */
export type EoaSigningMaterial = Hex | EoaExecutionSigner;
export function eoaExecutionSigner(material: EoaSigningMaterial): EoaExecutionSigner {
  if (typeof material !== "string") return material;
  return {
    signTypedData: async (typedData, chainId) => await signTypedData(material, typedData as never, chainId) as Hex,
    signAuthorization: (input) => signEip7702Authorization(material, input),
    signAndBroadcast: (tx, rpc, meta, guard, swapRoute) => signAndBroadcastTransaction(material, tx, rpc, meta, guard ? async (prepared) => { const commit = await guard(prepared); commit?.(); } : undefined, swapRoute),
  };
}

export async function resolveEoaExecutionSigner(account: Account, password: string, opId: string, options?: { checkPairing?: boolean }): Promise<EoaExecutionSigner> {
  if (account.type === "gridplus") {
    const assert7702Current = captureGridPlus7702Guard(account.id);
    await ensureGridPlusSigningSession(password);
    const { signAndBroadcastGridPlusTransaction, signGridPlusAuthorization, signGridPlusTypedDataForAccount } = await import("../gridplus/signing");
    const expectedEpoch = gridPlusSigningEpoch();
    // Async batches leave review before signing. Detect a missing pairing while the request is still pending.
    if (options?.checkPairing) {
      await withGridPlusClient({ account, opId, expectedEpoch, requires7702: true }, async () => undefined);
      assert7702Current();
    }
    return {
      assert7702Current,
      signTypedData: (typedData, chainId) => {
        assert7702Current();
        return signGridPlusTypedDataForAccount({ account, opId, expectedEpoch, requires7702: true, typedData, chainId });
      },
      signAuthorization: (authorization) => {
        if (!/^0x0{40}$/i.test(authorization.contractAddress)) assert7702Current();
        return signGridPlusAuthorization({ account, opId, expectedEpoch, authorization });
      },
      signAndBroadcast: (tx, _rpc, _meta, beforeBroadcast, swapRoute) => {
        if (gridPlusTransactionRequires7702(tx)) assert7702Current();
        if (tx.nonce === undefined) throw new Error("A reserved transaction nonce is required.");
        return signAndBroadcastGridPlusTransaction({ account, opId, expectedEpoch, tx: { ...tx, nonce: tx.nonce }, beforeBroadcast, swapRoute });
      },
    };
  }
  if (account.type !== "privateKey" && account.type !== "seedPhrase") throw new Error("Account does not support EOA execution.");
  const { resolveLocalBatchPrivateKey } = await import("../batch/batchLocalKeyRecovery");
  const key = await resolveLocalBatchPrivateKey(account.id, password);
  if (!key.ok) throw new Error(key.error);
  return eoaExecutionSigner(key.privateKey);
}
