import type { CombinedRequest } from "../requestModel";
import type { AppView } from "@/components/ScreenTransition";

const views = {
  tx: "txConfirm",
  batch: "batchTxConfirm",
  sig: "signatureConfirm",
  permission: "erc7715PermissionConfirm",
  crossDappBatch: "crossDappBatchConfirm",
} as const satisfies Record<CombinedRequest["type"], AppView>;

type RequestOf<T extends CombinedRequest["type"]> = Extract<CombinedRequest, {type: T}>["request"];
type Selection = {
  [K in Exclude<CombinedRequest["type"], "crossDappBatch">]: string | undefined;
};
type Setters = { [K in keyof Selection]: (request: RequestOf<K> | null) => void };

/** Move off a rejected request before the worker removes it. The first item
 * has no predecessor, so it uses the next item in the carousel instead. */
export function navigateAdjacentRequest(
  combined: CombinedRequest[], view: AppView, selected: Selection, set: Setters,
  setView: (view: AppView) => void,
) {
  if (combined.length < 2) return false;
  const index = combined.findIndex(item =>
    views[item.type] === view &&
    (item.type === "crossDappBatch" || selected[item.type] === item.request.id)
  );
  if (index < 0) return false;
  const target = combined[index > 0 ? index - 1 : 1];
  set.tx(target.type === "tx" ? target.request : null);
  set.batch(target.type === "batch" ? target.request : null);
  set.sig(target.type === "sig" ? target.request : null);
  set.permission(target.type === "permission" ? target.request : null);
  if (view !== views[target.type]) setView(views[target.type]);
  return true;
}
