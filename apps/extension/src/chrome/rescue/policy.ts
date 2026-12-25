import { rescueWindowMessage } from "./windowMessage";
import { getAddress, isAddress, zeroAddress, type Address } from "viem";
import type { GuidedGas } from "./guidedGas";
import type { RescueRelay } from "./capabilities";
import type { Account } from "../types";
import type { Asset, Holding } from "./envelope";

export const rescueOnly = "Compromised account. Transactions require a separate gas payer.";
export class RescueError extends Error {}
export class RescueWindowError extends RescueError {
  constructor(readonly retryAt: number, message: string) {
    super(message);
  }
}
/** Empty EOAs and exact EIP-7702 designators are eligible regardless of delegate. */
export function isRescueEoaCode(code: string | undefined): boolean {
  return code === undefined || code === "0x" || /^0xef0100[0-9a-f]{40}$/i.test(code);
}

export const local = (a: Account) => a.type === "privateKey" || a.type === "seedPhrase";
export const assetId = (a: Asset) => a.kind + ":" + a.token.toLowerCase() + ":" + a.id;
/** Live receipt verification only, scoped to the unlocked worker session. */
export type RescueRecord = {
  chainId: number;
  relay: RescueRelay;
  hash: `0x${string}`;
  payer: Address;
  recipient: Address;
  expires: number;
  assets: Holding[];
  before: string[];
  maxBlock?: string;
};
export type Selection = {
  chainId?: number;
  relay?: RescueRelay;
  sourceId: string;
  payerId: string;
  recipient: Address;
  assets: (Asset & { symbol?: string; decimals?: number })[];
  remember: boolean;
};
export type Review = Omit<Selection, "assets"> & {
  id: string;
  contractRecipient: boolean;
  customRpcHost?: string;
  callCount?: number;
  forward?: boolean;
  source: Address;
  payer: Address;
  delegate: string;
  assets: Holding[];
  expires: number;
  insufficientFunds?: boolean;
  gasOptions?: GuidedGas;
  feeTooLow?: boolean;
  maxCost: string;
  estimatedCost?: string;
  gas: string;
  maxFee: string;
  tip: string;
};
export function canPayForRescue(source: Account | undefined, payer: Account) {
  return local(payer) && !payer.compromised && payer.address.toLowerCase() !== source?.address.toLowerCase();
}
// Keep each payer nonce reserved until its submission window closes.
export function assertRescueWindowClosed(account: Account) {
  const retryAt = Object.values(account.rescueWindows ?? {}).reduce(
    (latest, window) => window.expires * 1000 > latest ? window.expires * 1000 : latest, 0,
  );
  const message = rescueWindowMessage(retryAt);
  if (message) throw new RescueWindowError(retryAt, message);
}

export function defaultPayer(account: Account | undefined) {
  if (account?.rescuePayerId) return account.rescuePayerId;
  // Earlier development builds saved separate choices outside Ethereum.
  // Carry forward a single choice, but never guess between different payers.
  const legacy = [...new Set(Object.values(account?.rescuePayers ?? {}))];
  return legacy.length === 1 ? legacy[0] : undefined;
}
export function roles(accounts: Account[], input: Selection) {
  const source = accounts.find((a) => a.id === input.sourceId);
  const payer = accounts.find((a) => a.id === input.payerId);
  if (!source?.compromised || !local(source)) throw new RescueError("Mark the exposed account first.");
  if (!payer || !canPayForRescue(source, payer)) throw new RescueError("Choose another gas payer.");
  if (
    typeof input.remember !== "boolean" ||
    !isAddress(input.recipient) ||
    BigInt(input.recipient) <= 0xffffn ||
    accounts.some((a) => a.compromised && a.address.toLowerCase() === input.recipient.toLowerCase())
  )
    throw new RescueError("Choose a different recipient address.");
  return { source, payer, recipient: getAddress(input.recipient) };
}

export function validateAssets(items: Asset[], blocked: Address[]): Asset[] {
  if (!Array.isArray(items) || !items.length || items.length > 10) throw new RescueError("Select 1–10 assets.");
  const seen = new Set<string>();
  const standards = new Map<Address, string>();
  return items.map(({ kind, token, id }) => {
    if (
      !["native", "erc20", "erc721", "erc1155"].includes(kind) ||
      !isAddress(token) ||
      (token === zeroAddress) !== (kind === "native") ||
      typeof id !== "string" ||
      !/^(0|[1-9]\d{0,77})$/.test(id) ||
      BigInt(id) >= 1n << 256n ||
      ((kind === "native" || kind === "erc20") && id !== "0")
    )
      throw new RescueError("Invalid rescue asset.");
    const asset = { kind, token: getAddress(token), id };
    if (
      blocked.includes(asset.token) ||
      seen.has(assetId(asset)) ||
      (standards.has(asset.token) && standards.get(asset.token) !== kind)
    )
      throw new RescueError("Duplicate or unsafe rescue asset.");
    standards.set(asset.token, kind);
    seen.add(assetId(asset));
    return asset;
  });
}
