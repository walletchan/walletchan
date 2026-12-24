import { feeTiers, feeTierIndex } from "@walletchan/shared/feeTiers";
import type { Account, AccountType } from "../types";

type Address = `0x${string}`;

const policy = {
  privateKey: "signer", seedPhrase: "signer", ledger: "signer",
  trezor: "signer", gridplus: "signer", keycardShell: "signer",
  safe: "safe", safeBunker: "bunker",
  impersonator: null, walletConnect: null, bankr: null,
} as const satisfies Record<AccountType, "signer" | "safe" | "bunker" | null>;

export const legendIndex = feeTiers.findIndex(tier => tier.id === "legend");

export async function bundleRanks(
  members: string[],
  accounts: Account[],
  safeOwners: (id: string, address: Address) => Promise<readonly string[]>,
  readShares: (owners: Address[]) => Promise<readonly (bigint | null)[]>,
) {
  const signers = new Set(accounts.filter(a => policy[a.type] === "signer").map(a => a.address.toLowerCase()));
  const selected = new Set(members);
  const eligible = new Map<Address, string>();
  let incomplete = false;
  for (const account of accounts) {
    const address = account.address.toLowerCase() as Address;
    if (!selected.has(address) || eligible.has(address)) continue;
    if (policy[account.type] === "signer" || (account.type === "safeBunker" && account.chainId === 8453 && !account.deploymentPending)) {
      eligible.set(address, account.id);
    } else if (account.type === "safe" && signers.size) {
      try {
        const owners = await safeOwners(account.id, address);
        if (owners.some(owner => signers.has(owner.toLowerCase()))) eligible.set(address, account.id);
      } catch {
        incomplete = true;
      }
    }
  }
  const addresses = [...eligible.keys()];
  const balances = addresses.length ? await readShares(addresses) : [];
  const ranks: Record<string, number> = {};
  addresses.forEach((address, i) => {
    const balance = balances[i];
    if (balance == null) incomplete = true;
    else if (balance >= feeTiers[legendIndex].minimum) ranks[address] = feeTierIndex(balance);
  });
  if (incomplete && !Object.keys(ranks).length) throw Error("Could not verify bundle tier");
  return { ranks, eligible: [...eligible.values()] };
}
