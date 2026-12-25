import { toEventSelector } from "viem";
import type { EthSimulateLog } from "../simulation/ethSimulateLogs";
import { USDC } from "./policy";

const transfer = toEventSelector("Transfer(address,address,uint256)");

export function tankCredit(logs: EthSimulateLog[], tank: string, sender?: string) {
  return netTokenCredit(logs, USDC, tank, sender);
}

export function netTokenCredit(logs: EthSimulateLog[], token: string, tank: string, sender?: string) {
  let total = 0n;
  const topic = (address: string) => "0x" + address.slice(2).toLowerCase().padStart(64, "0");
  for (const log of logs) {
    const [event, from, to] = log.topics?.map(t => t.toLowerCase()) ?? [];
    if (log.address?.toLowerCase() !== token.toLowerCase() || event !== transfer ||
        log.topics?.length !== 3 || !log.data || !/^0x[0-9a-f]{64}$/i.test(log.data)) continue;
    if (from === topic(tank)) total -= BigInt(log.data);
    if (to === topic(tank) && (!sender || from === topic(sender))) total += BigInt(log.data);
  }
  return total;
}
