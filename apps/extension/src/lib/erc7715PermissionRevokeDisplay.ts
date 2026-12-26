import { compactDecimal, periodName } from "./erc7715AmountFormat";
import { formatUnits } from "viem";

import type { Erc7715PermissionRevokeMeta } from "@/chrome/requests/pendingTxStorage";
import {
  isErc7715PeriodicPermissionType,
  isErc7715StreamPermissionType,
} from "@/lib/erc7715PermissionEditing";
import type { TokenDisplayMetadata } from "@/lib/tokenMetadataClient";

function frequencyLabel(seconds: number | undefined): string | null {
  return periodName(seconds) ?? (seconds ? `${seconds}s` : null);
}

export function formatErc7715RevokeAmount({
  meta,
  metadata,
  nativeSymbol,
  isNative,
}: {
  meta: Erc7715PermissionRevokeMeta;
  metadata: TokenDisplayMetadata | null;
  nativeSymbol: string;
  isNative: boolean;
}): string | null {
  if (!meta.amount) return null;

  try {
    const raw = BigInt(meta.amount);
    const decimals = isNative ? 18 : metadata?.decimals;
    const symbol = isNative ? nativeSymbol : metadata?.symbol || "tokens";
    if (typeof decimals !== "number") return `${raw.toString()} base units`;

    const amount = `${compactDecimal(formatUnits(raw, decimals))} ${symbol}`;
    const shouldShowFrequency =
      isErc7715PeriodicPermissionType(meta.permissionType || "") ||
      isErc7715StreamPermissionType(meta.permissionType || "");
    if (!shouldShowFrequency) return amount;

    const frequency = frequencyLabel(meta.periodDuration);
    return frequency ? `${amount} / ${frequency}` : amount;
  } catch {
    return null;
  }
}
