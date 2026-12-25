import { getSeedGroups } from "../accountStorage";
import { assertCurrentMasterAuthorization } from "../masterAuthorization";
import type { MasterMnemonicAccess } from "../mnemonic/masterAccess";
import { getMnemonic } from "../mnemonic/operations";
import { deriveGasTankAddress } from "./identity";
import { readTankUsdc } from "./balance";
import { checkIndex, nextTankIndex, readRegistry } from "./registry";
import { createPublicClient, erc20Abi } from "viem";
import { BASE_USDC_ADDRESS } from "@walletchan/shared/contracts";
import { secureHttpTransport } from "../network/rpcClient";
import { getStoredResolvedChainById } from "@/lib/chains";

async function recoveryAddresses(group: string, start: number, count: number, access: MasterMnemonicAccess) {
  const phrase = await getMnemonic(group, {
    password: access.password, mnemonicKey: access.mnemonicKey, legacyVaultKey: access.vaultKey,
  });
  assertCurrentMasterAuthorization(access.authEpoch);
  if (!phrase) throw Error("Missing seed");
  return Array.from({ length: count }, (_, i) => deriveGasTankAddress(phrase, start + i));
}

// Explicit user action only. The caller can page past gaps or restore a known index offline.
export async function recoverIndexes(group: string, first: unknown, size: unknown, access: MasterMnemonicAccess) {
  const start = checkIndex(first), count = checkIndex(size);
  if (!count || count > 10) throw Error("Invalid recovery range");
  checkIndex(start + count - 1);
  const epoch = access.authEpoch;
  const check = async () => {
    if (!(await getSeedGroups()).some(g => g.id === group)) throw Error("Seed changed");
    assertCurrentMasterAuthorization(epoch);
  };
  await check();
  const addresses = await recoveryAddresses(group, start, count, access);
  const found: number[] = [];
  for (const [i, address] of addresses.entries()) {
    await check();
    if (await readTankUsdc(address, check) > 0n) found.push(start + i);
  }
  return found;
}

// An imported phrase may have tanks on another device. Never present a funded
// or previously transacting address as a freshly created tank. Check one address
// at a time, without holding the wallet lock during the RPC round trip.
export async function checkNewIndex(group: string, access: MasterMnemonicAccess) {
  const registry = await readRegistry();
  if (!registry.importedGroups?.includes(group)) return;
  const index = nextTankIndex(registry.entries,group);
  const [address] = await recoveryAddresses(group,index,1,access);
  const chain = await getStoredResolvedChainById(8453);
  if (!chain?.rpcUrl || chain.isCustom) throw Error("Base unavailable");
  const client = createPublicClient({transport: secureHttpTransport(chain.rpcUrl,
    {timeout:8000,retryCount:0},{chainId:8453,priority:"portfolio"})});
  if (await client.getChainId() !== 8453) throw Error("Unexpected network");
  if (!(await getSeedGroups()).some(g => g.id === group)) throw Error("Seed changed");
  assertCurrentMasterAuthorization(access.authEpoch);
  const [balance,nonce] = await Promise.all([
    client.readContract({address:BASE_USDC_ADDRESS,abi:erc20Abi,functionName:"balanceOf",args:[address]}),
    client.getTransactionCount({address,blockTag:"pending"}),
  ]);
  return {index, used:balance > 0n || nonce > 0};
}
