export type Grants = Record<string, { accounts: string[]; methods: string[] }>;

export function approvedAddresses(grants: Grants, chainId?: number, method?: string) {
  const addresses = new Set<string>();
  for (const [key, grant] of Object.entries(grants)) {
    if (method && !grant.methods.includes(method)) continue;
    for (const account of grant.accounts) {
      const match = /^(eip155:[1-9]\d*):(0x[0-9a-fA-F]{40})$/.exec(account);
      if (!match || (key !== "eip155" && key !== match[1])) continue;
      if (chainId !== undefined && match[1] !== "eip155:" + chainId) continue;
      addresses.add(match[2].toLowerCase());
    }
  }
  return [...addresses];
}

export function selectedAddresses(input: unknown, approved: string[]) {
  if (!Array.isArray(input) || !input.length || input.length > 50 ||
      new Set(input).size !== input.length ||
      !input.every(value => typeof value === "string" && approved.includes(value))) {
    throw new Error("Select up to 50 approved addresses");
  }
  return input as string[];
}
