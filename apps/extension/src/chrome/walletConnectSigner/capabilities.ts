import { toHex } from "viem";
import type { WalletConnectAccount } from "../types";
import type { WalletSendCallsParams } from "../erc5792Types";
import { signerFor, grantedChains } from "./pairing";
import { atomicSupport, remoteMode } from "./batchPolicy";

const methods = ["wallet_sendCalls", "wallet_getCallsStatus"];

export async function atomicChains(account: WalletConnectAccount, ids: number[]) {
  const granted = await grantedChains(account, [...methods, "wallet_getCapabilities"], ids);
  if (!granted.length) return [];
  const request = await signerFor(account, granted[0], "wallet_getCapabilities");
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      request([account.address, granted.map(id => toHex(id))]),
      new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), 5000); }),
    ]);
    return granted.filter(id => atomicSupport(result, id));
  } finally {
    clearTimeout(timer);
  }
}

export async function planRemoteBatch(account: WalletConnectAccount, params: WalletSendCallsParams) {
  const chainId = Number(params.chainId);
  const native = (await grantedChains(account, methods, [chainId])).length > 0;
  const atomic = native && params.atomicRequired === true &&
    (await atomicChains(account, [chainId]).catch((): number[] => [])).includes(chainId);
  return remoteMode(params, native, atomic);
}

export async function prepareRemoteBatch(account: WalletConnectAccount, pending: import("../erc5792Types").PendingBatchTxRequest) {
  try {
    pending.remoteMode = await planRemoteBatch(account, pending.params);
    return true;
  } catch (error) {
    const { writeResultToStorage } = await import("../transactions/runtime");
    const { ERC5792_ERRORS } = await import("../erc5792Types");
    await writeResultToStorage("batchTxAck:" + pending.id, {
      success: false, error: error instanceof Error ? error.message : "Batch unsupported",
      code: pending.params.atomicRequired ? ERC5792_ERRORS.ATOMIC_NOT_SUPPORTED : ERC5792_ERRORS.UNSUPPORTED_CAPABILITY,
    });
    return false;
  }
}
