import type { Account, AccountType } from "../../src/chrome/types";

export const ADDRESS = "0x1111111111111111111111111111111111111111";

export function account(type: AccountType, suffix: string, address = ADDRESS, seedGroupId = `seed-${suffix}`): Account {
  return {
    id: `${type}-${suffix}`,
    type,
    address,
    createdAt: 1,
    ...(type === "seedPhrase"
      ? { seedGroupId, derivationIndex: 0 }
      : type === "ledger" || type === "keycardShell"
        ? {
            deviceId: type === "keycardShell" ? "0123abcd" : address.toLowerCase(),
            hdPath: "m/44'/60'/0'/0/0",
            hdIndex: 0,
          }
        : {}),
  } as Account;
}

export function requestFor(source: Account) {
  return {
    accountId: source.id,
    accountAddress: source.address,
    accountType: source.type,
    amount: "0.1",
  };
}

export function publicQuote(canAfford = true) {
  return Object.freeze({
    chainId: 11_155_111,
    amountWei: "101010101010101010",
    balanceWei: "500000000000000000",
    minimumAmountWei: "1000000000000000",
    protocolFeeWei: "1010101010101010",
    shieldedAmountWei: "100000000000000000",
    gasReserveWei: "200000000000000",
    totalRequiredWei: "101210101010101010",
    maxShieldableWei: "494802000000000000",
    vettingFeeBPS: "100",
    canAfford,
  });
}

export async function establishSession(password: string, passwordType: "master" | "agent" = "master") {
  const cryptoModule = await import("../../src/chrome/crypto");
  const session = await import("../../src/chrome/sessionCache");
  session.clearInMemoryAuthCache();
  session.setCachedVaultKey(
    await cryptoModule.importVaultKey(cryptoModule.generateVaultKey()),
  );
  session.setCachedPasswordType(passwordType);
  session.setCachedPasswordDirect(password);
  return session;
}
