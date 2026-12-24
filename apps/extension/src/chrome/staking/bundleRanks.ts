import { getAccounts } from "../accounts/repository";
import { normalizeAddresses } from "../portfolio/bundles";
import { getSafeAccountRecord } from "../safe/accountRepository";
import { verifySafeOnchainState } from "../safe/onchainState";
import { bundleRanks } from "./bundleAccess";
import { readBundleShares } from "./contractReads";

export async function getBundleRanks(addresses: string[]) {
  return bundleRanks(normalizeAddresses(addresses), await getAccounts(), async (id, address) => {
    const record = await getSafeAccountRecord(id);
    if (!record?.chains["8453"] || record.address.toLowerCase() !== address) return [];
    const state = await verifySafeOnchainState({ chainId: 8453, safeAddress: address });
    return state.capability === "blocked" ? [] : state.owners;
  }, readBundleShares);
}
