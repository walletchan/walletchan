import { parseErc20Arguments } from "./erc20Arguments";

/**
 * ERC20 transfer(address,uint256) detection and parsing.
 *
 * Function selector: 0xa9059cbb
 * Calldata layout: 4 bytes selector + 32 bytes recipient + 32 bytes amount
 *
 * Mirrors the shape of `erc20Approve.ts` so callers can treat the two the
 * same way (parse spender/recipient + amount in one call, refuse non-canonical
 * encodings that could hide the real address from a naive `.slice(-40)` parser).
 */

const TRANSFER_SELECTOR = "0xa9059cbb";

export interface ParsedTransfer {
  recipient: `0x${string}`;
  amount: bigint;
}

export function isErc20Transfer(data: string | undefined): boolean {
  if (!data) return false;
  return data.toLowerCase().startsWith(TRANSFER_SELECTOR);
}

export function parseTransferCalldata(data: string): ParsedTransfer | null {
  if (!isErc20Transfer(data)) return null;
  const args = parseErc20Arguments(data);
  return args && { recipient: args.address, amount: args.amount };
}
