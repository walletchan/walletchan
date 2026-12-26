/**
 * Persistent storage for pending wallet_addEthereumChain requests.
 * Requests are stored in chrome.storage.local and survive popup closes.
 */

import { metadataRequestQueue } from "./metadataRequestQueue";

export interface PendingAddChainRequest {
  id: string;
  chainId: number;
  chainName?: string;
  nativeCurrency?: { name: string; symbol: string; decimals: number };
  rpcUrls?: string[];
  blockExplorerUrls?: string[];
  origin: string;
  favicon: string | null;
  timestamp: number;
  tabId?: number;
  frameId?: number;
  senderOrigin?: string;
}

export const {
  get: getPendingAddChainRequests,
  save: savePendingAddChainRequest,
  remove: removePendingAddChainRequest,
} = metadataRequestQueue<PendingAddChainRequest>("pendingAddChainRequests", "Chain");
