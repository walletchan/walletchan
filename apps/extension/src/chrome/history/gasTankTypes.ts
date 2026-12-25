/** Display data only. The main status/hash belong to the original transaction. */
export interface GasTankHistoryMeta {
  stage: "refilling" | "delayed" | "locked" | "broadcasting" | "pending" | "confirmed" | "paused" | "failed";
  expired?: boolean;
  broadcastAt?: number;
  refundHash?: string;
  refundDestinationUsdc?: string;
  refundNative?: string;
  refundUsdc?: string;
  tank?: string;
  tankName?: string;
  wei?: string;
  refillUsd: string;
  baseGasUsd?: string;
  relayFeeUsd: string;
  sourceTxHash?: string;
  destinationTxHash?: string;
}
