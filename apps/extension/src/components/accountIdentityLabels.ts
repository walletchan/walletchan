import type { Account } from "@/chrome/types";

export function getSeedAccountLabel(
  account: Account,
  seedGroupMap: Map<string, string>,
) {
  if (account.type !== "seedPhrase") return null;
  const groupName = seedGroupMap.get(account.seedGroupId) || "Seed phrase";
  return `${groupName} · Account ${account.derivationIndex + 1}`;
}

export function getWalletTypeLabel(
  account: Account,
  seedGroupMap: Map<string, string>,
) {
  if (account.type === "walletConnect") return "WalletConnect";
  if (account.type === "bankr") return "Bankr API";
  if (account.type === "privateKey") return "Private key";
  if (account.type === "seedPhrase") {
    return getSeedAccountLabel(account, seedGroupMap) || "Seed phrase";
  }
  if (account.type === "keycardShell") return `Keycard Shell · Account ${account.hdIndex + 1}`;
  if (account.type === "ledger") return `Ledger · Account ${account.hdIndex + 1}`;
  if (account.type === "gridplus") return `Gridplus · Account ${account.hdIndex + 1}`;
  if (account.type === "safeBunker") return `${seedGroupMap.get(account.seedGroupId) || "Seed phrase"} · Bunker`;
  if (account.type === "trezor") return `Trezor · Account ${account.hdIndex + 1}`;
  if (account.type === "safe") return "Safe multisig";
  return "View only";
}

export function getAccountSettingsTypeLabel(account: Account): string {
  switch (account.type) {
    case "walletConnect": return "WalletConnect";
    case "bankr":
      return "Bankr";
    case "privateKey":
      return "Private Key";
    case "seedPhrase":
      return `Seed · #${account.derivationIndex}`;
    case "keycardShell": return "Keycard Shell";
    case "ledger":
      return "Ledger";
    case "gridplus":
      return "Gridplus";
    case "trezor":
      return "Trezor";
    case "impersonator":
      return "View-Only";
    case "safeBunker": return "Safe Bunker";
    case "safe":
      return "Safe";
  }
}
