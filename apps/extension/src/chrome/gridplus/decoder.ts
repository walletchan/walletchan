import { decodeFunctionData, encodeFunctionData, toFunctionSelector, type Abi, type AbiFunction, type Hex } from "viem";

/** Pinned SDK 4.0.0 / firmware >=0.15 generic EVM limits, including decoder header. */
export const GRIDPLUS_EVM_MAX_BYTES = 3019;
export const GRIDPLUS_DECODER_MAX_BYTES = 1024;

/** Restrict host-supplied display metadata and decoder complexity before SDK parsing. */
export function selectGridPlusDecoderAbi(abi: Abi, data: Hex): AbiFunction {
  if (!Array.isArray(abi) || abi.length > 2048 || data.length > 2 + GRIDPLUS_EVM_MAX_BYTES * 2) {
    throw new Error("This contract call is too large for Gridplus decoding.");
  }
  const matches = abi.filter((item): item is AbiFunction => item?.type === "function" && toFunctionSelector(item) === data.slice(0, 10));
  if (matches.length !== 1) throw new Error("A unique contract ABI is required for Gridplus decoding.");
  const entry = matches[0];
  let count = 0;
  const visit = (value: unknown, depth = 0): void => {
    if (depth > 8 || ++count > 256) throw new Error("This contract ABI is too complex for Gridplus decoding.");
    if (typeof value === "string" && (value.length > 128 || !/^[\x20-\x7e]*$/.test(value))) {
      throw new Error("This contract ABI contains unsupported display text.");
    }
    if (Array.isArray(value)) value.forEach((child) => visit(child, depth + 1));
    else if (value && typeof value === "object") Object.values(value).forEach((child) => visit(child, depth + 1));
  };
  visit(entry);
  const decoded = decodeFunctionData({ abi: [entry], data });
  const encoded = encodeFunctionData({ abi: [entry], functionName: decoded.functionName, args: decoded.args });
  if (encoded.toLowerCase() !== data.toLowerCase()) throw new Error("Contract calldata does not match its canonical ABI encoding.");
  return entry;
}

export function assertGridPlusDecoderFits(payloadBytes: number, decoderBytes = 0): void {
  if (!Number.isSafeInteger(payloadBytes) || payloadBytes <= 0 || !Number.isSafeInteger(decoderBytes) || decoderBytes < 0 ||
      decoderBytes > GRIDPLUS_DECODER_MAX_BYTES || payloadBytes + decoderBytes + (decoderBytes ? 8 : 0) > GRIDPLUS_EVM_MAX_BYTES) {
    throw new Error("This transaction is too large for full Gridplus review. Digest-only signing is disabled.");
  }
}
