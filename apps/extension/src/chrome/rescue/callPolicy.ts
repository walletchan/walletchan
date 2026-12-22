import { decodeFunctionData, erc20Abi, getAddress, isAddress, zeroAddress, type Address, type Hex } from "viem";
import { normalizeTransactionValue } from "../transactionValidation";
import { contracts } from "./contracts";
import type { Call, Holding } from "./envelope";
import { RescueError, validateAssets } from "./policy";

type Input = { to?: string | null; value?: string; data?: string };
export function checkedCalls(inputs: Input[], source: Address, payer: Address): Call[] {
  if (!Array.isArray(inputs) || !inputs.length || inputs.length > 32)
    throw new RescueError("Review 1–32 calls together.");
  let size = 0;
  const blocked = [source, zeroAddress, ...Object.values(contracts)].map((a) => a.toLowerCase());
  return inputs.map((input) => {
    const data = input.data ?? "0x";
    const value = normalizeTransactionValue(input.value);
    if (
      !input.to ||
      !isAddress(input.to) ||
      blocked.includes(input.to.toLowerCase()) ||
      (input.to.toLowerCase() === payer.toLowerCase() && data !== "0x") ||
      typeof data !== "string" ||
      (size += data.length) > 196608 ||
      !/^0x([0-9a-f]{2})*$/i.test(data) ||
      !value.ok ||
      BigInt(value.value) >= 1n << 256n
    )
      throw new RescueError("Unsupported target, contract creation or malformed call.");
    return { to: getAddress(input.to), value: BigInt(value.value), data: data as Hex };
  });
}

export function checkedMinimums(items: Holding[], blocked: Address[]): Holding[] {
  return validateAssets(items, blocked).map((a, i) => {
    const amount = items[i].amount;
    if (
      typeof amount !== "string" ||
      !/^[1-9]\d{0,77}$/.test(amount) ||
      BigInt(amount) >= 1n << 256n ||
      (a.kind === "erc721" && amount !== "1")
    )
      throw new RescueError("Invalid transfer amount.");
    return { ...a, amount };
  });
}

// Direct Send and dapp transfer calls get the same receipt guard as the guided flow.
export function transferReceipt(call: Call) {
  if (call.data === "0x" && call.value > 0n)
    return {
      recipient: call.to,
      assets: [{ kind: "native", token: zeroAddress, id: "0", amount: String(call.value) } as Holding],
    };
  if (call.data.slice(0, 10).toLowerCase() === "0xa9059cbb" && call.data.length === 138 && !call.value) {
    const decoded = decodeFunctionData({ abi: erc20Abi, data: call.data });
    if (decoded.functionName === "transfer")
      return {
        recipient: getAddress(decoded.args[0]),
        assets: [{ kind: "erc20", token: call.to, id: "0", amount: String(decoded.args[1]) } as Holding],
      };
  }
}
