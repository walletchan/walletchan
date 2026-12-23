import { getAddress } from "viem";
import type { KeycardShellAccount } from "../types";

export const MAX_SHELL_ACCOUNTS_PER_IMPORT = 20;

export function checkIndex(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value > 0x7fffffff) {
    throw new Error("Invalid Keycard Shell derivation index.");
  }
  return value;
}

export function decodeKeycardAccount(account: KeycardShellAccount): KeycardShellAccount {
  if (typeof account.hdPath !== "string" || typeof account.address !== "string") {
    throw new Error("Invalid Keycard Shell account.");
  }
  const path = /^m\/44'\/60'\/(0|[1-9]\d{0,9})'\/(?:0\/)?(0|[1-9]\d{0,9})$/.exec(account.hdPath);
  if (path) checkIndex(Number(path[1]));
  if (!path || Number(path[2]) !== checkIndex(account.hdIndex) ||
      typeof account.deviceId !== "string" || !/^[a-f\d]{8}$/.test(account.deviceId) ||
      account.deviceId === "00000000" || account.type !== "keycardShell" ||
      typeof account.id !== "string" || !account.id || !Number.isSafeInteger(account.createdAt) ||
      (account.displayName !== undefined && typeof account.displayName !== "string") ||
      Object.keys(account).some(k => !["type","id","address","deviceId","hdPath","hdIndex","createdAt","displayName"].includes(k))) {
    throw new Error("Invalid Keycard Shell account.");
  }
  return { ...account, address: getAddress(account.address) };
}
