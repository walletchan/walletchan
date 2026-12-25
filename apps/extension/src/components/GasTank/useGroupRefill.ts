import { reviewGas, groupValue, type GroupReview } from "@/constants/gasTank";
import type { GasEstimate } from "@/chrome/gas/types";
import { useRefillChoice } from "./useRefillChoice";

export function useGroupRefill(id:string, accountId:string | undefined, from:string, chainId:number,
  group:GroupReview | undefined, estimates:GasEstimate[] | null, payment:string, disabled:boolean, accountType?:string) {
  const calls = group?.kind === "swap" ? group.entries.map(entry => entry.tx) : group?.calls ?? [];
  let value:string | undefined;
  try { value = String(groupValue(calls)); } catch { /* malformed values block signing */ }
  const gas = reviewGas(group, estimates, chainId);
  const atomic = group?.kind === "crossDapp" || (calls.length > 1 && !(group?.kind === "swap" && group.sequential));
  return useRefillChoice({id,accountId,accountAddress:from,accountType:accountType==="privateKey" || accountType==="seedPhrase" ? accountType : undefined,
    origin:"",timestamp:0,chainName:"",favicon:null,tx:{from,to:calls[0]?.to ?? null,value,chainId}},
    disabled || !group || !value || calls.some(c => !c.to) || atomic !== !!group?.delegation,
    payment,gas,group);
}
