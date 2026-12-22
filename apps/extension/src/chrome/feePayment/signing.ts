import { rescueOnly } from "@/chrome/rescue/policy";
import { hasAccountTypeCapability } from "../hardware/accountCapabilities";
import { gridPlusSigningEpoch } from "../gridplus/repository";
import { resolveEoaExecutionSigner, type EoaExecutionSigner, type EoaSigningMaterial } from "../eoaExecution/signer";
import { signMessageViaApi } from "../bankr/signing";
import type { Account } from "../types";
import type { Hex, PackedUserOperationV07 } from "./pimlicoTypes";
import {
  getUserOperationTypedData,
  signMetaMaskUserOperation,
} from "./userOperation";

function jsonSafeTypedData(value: unknown): unknown {
  if (typeof value === "bigint") return value.toString();
  if (Array.isArray(value)) return value.map(jsonSafeTypedData);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [key, jsonSafeTypedData(child)]),
    );
  }
  return value;
}

export type FeePaymentSigner =
  | {
      account: Extract<
        Account,
        { type: "privateKey" | "seedPhrase" | "ledger" }
      >;
      privateKey: Hex;
      eoaSigner?: never;
      apiKey?: never;
    }
  | { account: Extract<Account, { type: "gridplus" }>; eoaSigner: EoaExecutionSigner; epoch: string; privateKey?: never; apiKey?: never }
  | {
      account: Extract<Account, { type: "bankr" }>;
      apiKey: string;
      eoaSigner?: never;
      privateKey?: never;
    };

export async function signPreparedUserOperation(
  signer: FeePaymentSigner,
  userOperation: PackedUserOperationV07,
  chainId: number,
): Promise<Hex> {
  if (
    signer.account.address.toLowerCase() !==
    userOperation.sender.toLowerCase()
  ) {
    throw new Error("UserOperation account no longer matches the reviewed account");
  }
  if (signer.account.compromised) throw new Error(rescueOnly);
  if (signer.eoaSigner) {
    if (!hasAccountTypeCapability(signer.account.type, "feeTokenExecution")) {
      throw new Error("GridPlus token gas is disabled in this build");
    }
    return signer.eoaSigner.signTypedData(getUserOperationTypedData(userOperation, chainId), chainId);
  }
  if (signer.privateKey) {
    return signMetaMaskUserOperation(
      signer.privateKey,
      userOperation,
      chainId,
    );
  }
  const result = await signMessageViaApi(
    signer.apiKey,
    "eth_signTypedData_v4",
    [
      signer.account.address,
      jsonSafeTypedData(
        getUserOperationTypedData(userOperation, chainId),
      ),
    ],
  );
  return result.signature as Hex;
}

export async function resolveGridPlusFeePaymentSigner(account: Extract<Account, { type: "gridplus" }>, password: string, opId: string): Promise<FeePaymentSigner> {
  const eoaSigner = await resolveEoaExecutionSigner(account, password, opId);
  return createEoaFeePaymentSigner(account, eoaSigner);
}

/** Last synchronous guard after a potentially long hardware approval. */
export function assertFeePaymentSignerCurrent(signer: FeePaymentSigner): void {
  signer.eoaSigner?.assert7702Current?.();
  if (signer.eoaSigner && signer.epoch !== gridPlusSigningEpoch()) throw new Error("Signing session changed. Review the request again.");
}

/** Reuse already-resolved signing material without reopening a signing session. */
export function createEoaFeePaymentSigner(
  account: Extract<Account, { type: "privateKey" | "seedPhrase" | "gridplus" }>,
  material: EoaSigningMaterial,
): FeePaymentSigner {
  if (account.type === "gridplus") {
    if (typeof material === "string") throw new Error("Gridplus requires a device signer");
    return { account, eoaSigner: material, epoch: gridPlusSigningEpoch() };
  }
  if (typeof material !== "string") throw new Error("Local account requires a local signer");
  return { account, privateKey: material };
}
