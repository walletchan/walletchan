import { BungeeStatusCode, TERMINAL_STATUS_CODES } from "@walletchan/shared/bungee";
import type { BridgeMeta } from "../history/types";
import { updateTxInHistory } from "../history/repository";
import { removePendingBridge, updatePendingBridge, type PendingBridge } from "../requests/pendingBridgeStorage";
import { showNotification } from "../transactions/notification";
import { fetchBridgeStatus } from "./client";

type Route = NonNullable<BridgeMeta["routes"]>[number];

export async function refreshRoutes(routes: Route[], sourceTxHash: string, read = fetchBridgeStatus) {
  const updated = await Promise.all(routes.map(async (route) => {
    if (TERMINAL_STATUS_CODES.has(route.bungeeStatusCode ?? 0)) return route;
    try {
      const response = await read({ requestHash: route.requestHash, txHash: sourceTxHash });
      const status = response.result?.[0];
      const id = status?.quoteId ?? status?.hash;
      const hash = status?.originData?.txHash;
      if (!response.success || !status || (id && id !== route.requestHash) ||
          (hash && hash.toLowerCase() !== sourceTxHash.toLowerCase())) return route;
      return {
        ...route,
        bungeeStatusCode: status.bungeeStatusCode,
        routeName: status.routeDetails?.name ?? route.routeName,
        destinationTxHash: status.destinationData?.txHash ?? route.destinationTxHash,
        refundTxHash: status.refund?.txHash ?? route.refundTxHash,
      };
    } catch {
      return route;
    }
  }));
  const codes = updated.map((route) => route.bungeeStatusCode ?? BungeeStatusCode.PENDING);
  const delivered = codes.filter((code) => code === BungeeStatusCode.SETTLED || code === BungeeStatusCode.FULFILLED).length;
  const terminal = codes.every((code) => TERMINAL_STATUS_CODES.has(code));
  const code = !terminal ? BungeeStatusCode.PENDING
    : delivered === updated.length ? BungeeStatusCode.FULFILLED
    : codes.every((value) => value === BungeeStatusCode.REFUNDED) ? BungeeStatusCode.REFUNDED
    : BungeeStatusCode.CANCELLED;
  return { updated, delivered, terminal, code };
}

export async function pollGroupedRoutes(entry: PendingBridge, bridge: BridgeMeta) {
  const { updated, delivered, terminal, code } = await refreshRoutes(bridge.routes!, entry.sourceTxHash);
  await updateTxInHistory(entry.txId, { bridge: { ...bridge, routes: updated, bungeeStatusCode: code } });
  await updatePendingBridge(entry.sourceTxHash, { bungeeStatusCode: code, lastPolledAt: Date.now() });
  if (!terminal) return false;
  await showNotification("bridge-group-" + entry.txId, "Bridge update",
    delivered + " of " + updated.length + " delivered on " + entry.destinationChainName + ". See Activity for details.");
  await removePendingBridge(entry.sourceTxHash);
  return true;
}
