import { getStoredRpcUrl } from "@/lib/chains";
import { bundleClient, recentReads } from "./bundleRpc";
import { getAccounts } from "../accounts/repository";
import { normalizeAddresses } from "../portfolio/bundles";
import { getSafeAccountRecord } from "../safe/accountRepository";
import { verifySafeOnchainState } from "../safe/onchainState";
import { bundleRanks } from "./bundleAccess";
import { readBundleShares } from "./contractReads";

const cachedOwners = recentReads<readonly string[]>(30_000);

export async function getBundleRanks(addresses: string[], editing = false) {
  const url = await getStoredRpcUrl(8453);
  return bundleRanks(normalizeAddresses(addresses), await getAccounts(), async (id, address) => {
    const record = await getSafeAccountRecord(id);
    if (!record?.chains["8453"] || record.address.toLowerCase() !== address) return [];
    if (!url) throw Error("Base RPC is not configured");
    return cachedOwners(JSON.stringify([url, id, address, record.chains["8453"].configEpoch]), async () => {
      const state = await verifySafeOnchainState({ chainId: 8453, safeAddress: address, client: bundleClient(url) });
      return state.capability === "blocked" ? [] : state.owners;
    });
  }, async address => {
    if (!url) throw Error("Base RPC is not configured");
    return readBundleShares(url, address);
  }, editing);
}
