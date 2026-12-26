import { normalizeGridPlusRelay } from "../../lib/gridPlusRelay";
import { getAddress, isAddress } from "viem";
import { isGridPlusPath } from "./derivation";
import type { GridPlusAccount, GridPlusCredential, GridPlusPairingMap } from "./types";

export function gridPlusRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Invalid GridPlus record.");
  }
  return value as Record<string, unknown>;
}

export function gridPlusId(value: unknown): string {
  if (typeof value !== "string" || !/^[a-zA-Z0-9-]{1,64}$/.test(value)) {
    throw new Error("Invalid GridPlus identity.");
  }
  return value;
}

export function gridPlusDeviceId(value: unknown): string {
  if (typeof value !== "string" || !/^[a-zA-Z0-9]{6}$/.test(value)) {
    throw new Error("Enter the six-character Gridplus device ID.");
  }
  return value;
}

export function gridPlusWalletUid(value: unknown): string {
  if (typeof value !== "string" || !/^[0-9a-f]{64}$/.test(value) || /^0+$/.test(value)) {
    throw new Error("Unlock the expected wallet on your Gridplus.");
  }
  return value;
}

export function decodeGridPlusAccount(value: unknown): GridPlusAccount {
  const row = gridPlusRecord(value);
  const allowed = new Set(["id", "type", "address", "displayName", "createdAt", "deviceId", "walletUid", "hdPath", "hdIndex", "eip7702Disabled"]);
  if (Object.keys(row).some((key) => !allowed.has(key)) || row.type !== "gridplus" ||
      typeof row.address !== "string" || !isAddress(row.address) ||
      (row.eip7702Disabled !== undefined && typeof row.eip7702Disabled !== "boolean") ||
      typeof row.hdIndex !== "number" || !isGridPlusPath(row.hdPath, row.hdIndex) ||
      !Number.isSafeInteger(row.createdAt) || (row.createdAt as number) < 0 ||
      (row.displayName !== undefined && (typeof row.displayName !== "string" || row.displayName.length > 100))) {
    throw new Error("Invalid GridPlus account.");
  }
  return {
    id: gridPlusId(row.id), type: "gridplus", address: getAddress(row.address),
    createdAt: row.createdAt as number, deviceId: gridPlusId(row.deviceId),
    walletUid: gridPlusWalletUid(row.walletUid), hdPath: row.hdPath,
    hdIndex: row.hdIndex, ...(row.eip7702Disabled === undefined ? {} : { eip7702Disabled: row.eip7702Disabled as boolean }), ...(row.displayName === undefined ? {} : { displayName: row.displayName as string }),
  };
}

export function assertGridPlusPairingLimit(records: object) {
  if (Object.keys(records).length > 100) throw new Error("Too many GridPlus pairings.");
}

export function decodeGridPlusPairings(value: unknown): GridPlusPairingMap {
  if (value === undefined) return {};
  const root = gridPlusRecord(value);
  if (root.version !== 1 || Object.keys(root).some((key) => key !== "version" && key !== "records")) {
    throw new Error("Invalid GridPlus pairing storage.");
  }
  const records = gridPlusRecord(root.records);
  assertGridPlusPairingLimit(records);
  return Object.fromEntries(Object.entries(records).map(([id, value]) => {
    gridPlusId(id);
    const row = gridPlusRecord(value);
    const encrypted = gridPlusRecord(row.encryptedCredential);
    if (Object.keys(row).some((key) => !["deviceId", "generation", "label", "addedAt", "encryptedCredential"].includes(key)) ||
        typeof row.label !== "string" || !/^[^\p{Cc}]{1,64}$/u.test(row.label) ||
        !Number.isSafeInteger(row.addedAt) || (row.addedAt as number) < 0 ||
        Object.keys(encrypted).some((key) => !["ciphertext", "iv", "salt"].includes(key)) ||
        encrypted.salt !== "" || typeof encrypted.iv !== "string" || !/^[A-Za-z0-9+/]{16}$/.test(encrypted.iv) ||
        typeof encrypted.ciphertext !== "string" || encrypted.ciphertext.length < 24 || encrypted.ciphertext.length > 4096 ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(encrypted.ciphertext)) {
      throw new Error("Invalid GridPlus pairing storage.");
    }
    return [id, { deviceId: gridPlusDeviceId(row.deviceId), generation: gridPlusId(row.generation),
      label: row.label, addedAt: row.addedAt as number,
      encryptedCredential: { ciphertext: encrypted.ciphertext, iv: encrypted.iv, salt: "" } }];
  }));
}

export function decodeGridPlusCredential(value: unknown, expected: { pairingId: string; deviceId: string; generation: string }): GridPlusCredential {
  const row = gridPlusRecord(value);
  if (Object.keys(row).some((key) => !["version", "purpose", "pairingId", "deviceId", "generation", "privateKey", "relayUrl"].includes(key)) ||
      (row.relayUrl !== undefined && normalizeGridPlusRelay(row.relayUrl) !== row.relayUrl) ||
      row.version !== 1 || row.purpose !== "gridplus-pairing" ||
      row.pairingId !== expected.pairingId || row.deviceId !== expected.deviceId || row.generation !== expected.generation ||
      typeof row.privateKey !== "string" || !/^[0-9a-f]{64}$/.test(row.privateKey) || /^0+$/.test(row.privateKey)) {
    throw new Error("GridPlus pairing credential could not be verified.");
  }
  return row as unknown as GridPlusCredential;
}
