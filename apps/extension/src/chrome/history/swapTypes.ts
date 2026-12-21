export interface SwapMeta {
  /** Input symbols for grouped swaps. Grouped bridges already store them on routes. */
  sellTokenSymbols?: string[];
  sellTokenSymbol: string;
  sellTokenLogo: string | null;
  buyTokenSymbol: string;
  buyTokenLogo: string | null;
}

/** Source-chain bridge metadata with an optional settled destination leg. */
export interface BridgeMeta {
  /** Only present for several independent Socket orders sharing a source hash. */
  routes?: Array<{
    requestHash: string;
    symbol: string;
    routeName?: string;
    bungeeStatusCode?: number;
    destinationTxHash?: string;
    refundTxHash?: string;
  }>;
  /** Socket quote ID retained under its released field name. */
  requestHash?: string;
  sourceChainId: number;
  sourceTxHash?: string;
  destinationChainId: number;
  destinationChainName: string;
  /** Filled only after bridge settlement discovers the destination leg. */
  destinationTxHash?: string;
  bungeeStatusCode?: number;
  routeName?: string;
  /** Defaults to the source sender when absent. */
  receiverAddress?: string;
  refundTxHash?: string;
}
