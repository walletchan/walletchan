import { normalizeRefillAmount } from "@/constants/refillAmount";
import { activeTank, sameTank, type TankRef, type TankRegistry } from "./registry";

export function storedRefillSize(value: unknown) {
  return normalizeRefillAmount(value, "stored") ?? "0.50";
}

export async function refillSize(tank?: TankRef): Promise<string> {
  const data = await chrome.storage.local.get(tank ? "gasTanks" : ["gasTanks", "seedGroups"]);
  const registry: TankRegistry = data.gasTanks ?? { entries: [] };
  const ref = tank ?? activeTank(data.seedGroups ?? [], registry);
  const entry = ref && registry.entries.find(item => sameTank(item, ref));
  return storedRefillSize(entry?.refillUsd);
}
