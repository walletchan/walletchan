/** After selector validation, require exactly one canonical address and one uint256.
 * Nonzero high bytes could hide the real spender or recipient in a truncated display.
 */
export function parseErc20Arguments(data: string) {
  if (data.length !== 138) return null;
  const word = data.slice(10, 74).toLowerCase();
  if (!/^0{24}[0-9a-f]{40}$/.test(word)) return null;
  try {
    return { address: `0x${word.slice(-40)}` as const, amount: BigInt(`0x${data.slice(74)}`) };
  } catch {
    return null;
  }
}
