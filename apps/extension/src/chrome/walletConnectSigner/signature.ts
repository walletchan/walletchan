import { isHex, recoverMessageAddress, recoverTypedDataAddress, toHex } from "viem";
import type { WalletConnectAccount } from "../types";
import { enforcePendingRequestAuthorizationAtConfirmation } from "../requests/pendingRequestLifecycle";
import type { PendingSignatureRequest } from "../requests/pendingSignatureStorage";
import { signerFor } from "./pairing";

export async function prepareRemoteSignature(account: WalletConnectAccount, pending: PendingSignatureRequest) {
  const request = pending.signature;
  const { method, params, chainId } = request;
  if (account.compromised || !["personal_sign", "eth_signTypedData_v3", "eth_signTypedData_v4"].includes(method)) {
    throw new Error("Unsupported signing request");
  }
  const send = await signerFor(account, chainId, method);
  const personal = method === "personal_sign";
  if (personal && typeof params[0] !== "string") throw new Error("Invalid message");
  const message = personal ? (isHex(params[0]) ? params[0] : toHex(params[0])) : "0x";
  const data = personal ? null : typeof params[1] === "string" ? JSON.parse(params[1]) : params[1];
  if (!personal && (!data?.primaryType || (data.domain?.chainId != null && Number(data.domain.chainId) !== chainId))) {
    throw new Error("Invalid typed data or network mismatch");
  }
  return async () => {
    const signature = await send(personal ? [message, account.address] : [account.address, JSON.stringify(data)], async () => {
      const auth = await enforcePendingRequestAuthorizationAtConfirmation("signature", pending);
      if (!auth.authorized) throw new Error(auth.error);
    });
    if (!isHex(signature)) throw new Error("Invalid wallet signature");
    const recovered = personal
      ? await recoverMessageAddress({ message: { raw: message }, signature })
      : await recoverTypedDataAddress({ ...data, signature });
    if (recovered.toLowerCase() !== account.address.toLowerCase()) throw new Error("Signature does not match this account");
    return signature;
  };
}
