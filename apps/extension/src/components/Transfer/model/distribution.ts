import { encodeFunctionData, erc20Abi, formatUnits, getAddress, isAddress, keccak256, parseAbi, toHex, zeroAddress, type Address, type Hex } from "viem";
import { buildTransferTx } from "@/chrome/transferUtils";
import type { PortfolioToken } from "@/chrome/portfolio/api";
import type { PreparedSwapTxEntry } from "../../Swap/swapViewTypes";
import { isFunded, units } from "../../MultiToken/model";

export type Payment = { address: string; amount: string };

export function splitEvenly(total: bigint, count: number, decimals: number) {
  const n = BigInt(count);
  return Array.from({ length: count }, (_, i) => total
    ? formatUnits(total / n + (BigInt(i) < total % n ? 1n : 0n), decimals) : "");
}

export function validatePayments(token: PortfolioToken, total: string, payments: Payment[]) {
  const value = units(total, token.decimals);
  if (!isFunded(token) || !value || value > units(token.balance, token.decimals)) throw Error("Check the total and available balance.");
  if (payments.length < 2 || payments.some(({ address }) => !isAddress(address, { strict: false }) || address === zeroAddress))
    throw Error("Check each recipient address.");
  const addresses = payments.map(p => getAddress(p.address));
  if (new Set(addresses).size !== payments.length) throw Error("Combine amounts for the same recipient.");
  const amounts = payments.map(p => units(p.amount, token.decimals));
  if (amounts.includes(0n) || amounts.reduce((a, b) => a + b, 0n) !== value)
    throw Error("Enter amounts for each recipient that add up to the total.");
  return { addresses, amounts, value };
}

// banteg/disperse wagmi-disperse/src/deploy.ts. Pin the executable runtime,
// excluding the Solidity metadata trailer, for both deployment methods.
export const deployments = ["0xD152f549545093347A162Dce210e7293f1452150", "0xd15fE25eD0Dba12fE05e7029C88b10C25e8880E3"] as const;
export function verifiedRuntime(code?: Hex) {
  return !!code && code.length === 3562 && keccak256(code.slice(0, 3476) as Hex) ===
    "0xab5361a2ceb73b9f4ae4dc31c9079082571483cbd6115cc3010aa93963634d6b";
}
const abi = parseAbi(["function disperseEther(address[],uint256[]) payable", "function disperseToken(address,address[],uint256[])"]);

export function paymentCalls(token: PortfolioToken, from: string, payments: Payment[], total: string, disperse?: Address) {
  const { addresses, amounts, value } = validatePayments(token, total, payments);
  const native = token.contractAddress === "native";
  function entry(parts: ReturnType<typeof buildTransferTx>, functionName?: string): PreparedSwapTxEntry {
    return { tx: { ...parts, chainId: token.chainId, from }, functionName,
      origin: functionName === "approve" ? "Approve " + token.symbol : "Distribute " + token.symbol + " to " + payments.length + " recipients",
      favicon: token.logoUrl ?? null };
  }
  if (!disperse) return payments.map(({ amount }, i) =>
    entry(buildTransferTx({ ...token, to: addresses[i], amount }), native ? undefined : "transfer"));
  if (native) return [entry({ to: disperse, value: toHex(value),
    data: encodeFunctionData({ abi, functionName: "disperseEther", args: [addresses, amounts] }) }, "disperseEther")];
  const asset = getAddress(token.contractAddress);
  return [
    entry({ to: asset, value: "0x0", data: encodeFunctionData({
      abi: erc20Abi, functionName: "approve", args: [disperse, value],
    }) }, "approve"),
    entry({ to: disperse, value: "0x0", data: encodeFunctionData({
      abi, functionName: "disperseToken", args: [asset, addresses, amounts],
    }) }, "disperseToken"),
  ];
}
