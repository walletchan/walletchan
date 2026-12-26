/**
 * Persistent storage for pending wallet_watchAsset requests.
 * Requests are stored in chrome.storage.local and survive popup closes.
 */

import { metadataRequestQueue } from "./metadataRequestQueue";

export interface WatchAssetParams {
  address: string;
  symbol: string;
  decimals: number;
  image?: string;
}

export interface PendingWatchAssetRequest {
  id: string;
  asset: WatchAssetParams;
  chainId: number;
  origin: string;
  favicon: string | null;
  timestamp: number;
  tabId?: number;
  frameId?: number;
  senderOrigin?: string;
}

export const {
  get: getPendingWatchAssetRequests,
  save: savePendingWatchAssetRequest,
  remove: removePendingWatchAssetRequest,
} = metadataRequestQueue<PendingWatchAssetRequest>("pendingWatchAssetRequests", "Asset");
