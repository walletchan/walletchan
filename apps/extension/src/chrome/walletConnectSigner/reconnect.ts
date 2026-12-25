import { getAccounts } from "../accounts/repository";
import { getBundleStatuses, updateBundleStatus } from "../batch/bundleStatusStorage";
import { BUNDLE_STATUS } from "../erc5792Types";
import { refreshRemoteBatchModes } from "../requests/pendingBatchTxStorage";
import type { WalletConnectAccount } from "../types";
import { approvedAddresses, type Grants } from "./policy";

export async function resumableBatches(addresses: string[], grants: Grants) {
  const resumable = new Map<string, string>();
  const affected = new Set<string>();
  const accounts = await getAccounts();
  for (const { id, remote, status, chainId } of await getBundleStatuses()) {
    if (!remote || status !== BUNDLE_STATUS.PENDING) continue;
    const account = accounts.find(row => row.id === remote.accountId);
    if (account?.type !== "walletConnect" || account.compromised) continue;
    const address = account.address.toLowerCase();
    if (!addresses.includes(address) || !approvedAddresses(grants, chainId, "wallet_getCallsStatus").includes(address)) continue;
    resumable.set(id, remote.binding);
    affected.add(address);
  }
  return { resumable, affected: [...affected] };
}

/** A master-approved replacement may resume only the status reads pending at account selection. */
export async function refreshAfterPairing(
  account: WalletConnectAccount, grants: Grants, resumable: Map<string, string> | undefined, authorize: () => void,
) {
  if (account.compromised) return;
  const address = account.address.toLowerCase();
  const allows = (chain: number, method: string) => approvedAddresses(grants, chain, method).includes(address);
  await refreshRemoteBatchModes(account.id, address, chain =>
    allows(chain, "wallet_sendCalls") && allows(chain, "wallet_getCallsStatus"));
  if (!resumable?.size) return;
  for (const { id, remote, chainId } of await getBundleStatuses()) {
    if (!remote || remote.accountId !== account.id || resumable.get(id) !== remote.binding ||
        !allows(chainId, "wallet_getCallsStatus")) continue;
    await updateBundleStatus(id, { remote: { ...remote, binding: account.sessionBinding } }, row => {
      authorize();
      return row.status === BUNDLE_STATUS.PENDING && row.remote?.accountId === account.id &&
        row.remote.binding === remote.binding && row.remote.id === remote.id && row.chainId === chainId;
    });
    const { trackRemoteBundle } = await import("./tracking");
    void trackRemoteBundle(id, true);
  }
}
