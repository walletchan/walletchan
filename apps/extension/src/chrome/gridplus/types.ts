export type { GridPlusAccount } from "../types";
import type { EncryptedData } from "../crypto";

export interface GridPlusPairing {
  deviceId: string;
  generation: string;
  label: string;
  addedAt: number;
  encryptedCredential: EncryptedData;
}

export interface GridPlusCredential {
  version: 1;
  purpose: "gridplus-pairing";
  pairingId: string;
  deviceId: string;
  generation: string;
  privateKey: string;
  relayUrl?: string;
}

export type GridPlusPairingMap = Record<string, GridPlusPairing>;
export const GRIDPLUS_PAIRINGS_KEY = "gridplusPairings";
export const GRIDPLUS_APP_NAME = "WalletChan";
