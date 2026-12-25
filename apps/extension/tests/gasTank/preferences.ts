import { selectTankSeed } from "../../src/chrome/gasTank/selection";
import { readRegistry, tankKey } from "../../src/chrome/gasTank/registry";

export async function saveRefillSize(amount: string) {
  const result = await selectTankSeed({ action: "refill", amount, tankId: tankKey((await readRegistry()).active ?? { group: "s", index: 0 }) });
  return result.amount;
}
