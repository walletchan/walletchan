import { PREVIEW_EPOCH_MS, PREVIEW_WALLETS } from "./fixtures";

export const previewGridPlusAccount = {
  type: "gridplus", id: PREVIEW_WALLETS.privateKey.accountId, address: PREVIEW_WALLETS.privateKey.address,
  displayName: "GridPlus", createdAt: PREVIEW_EPOCH_MS,
  hdIndex: 0, hdPath: "m/44'/60'/0'/0/0", deviceId: "preview", walletUid: "preview",
} as const;
