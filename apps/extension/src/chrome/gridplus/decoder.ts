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

// Bound the complete tree, including sibling groups, before SDK compilation.
export const MAX_NESTED_DEPTH = 3;
export const MAX_INNER_CALLS = 8;

export interface GridPlusNestedDecoder {
  implementation?: string;
  index: number;
  target: Hex;
  calls: { data: Hex; abi: AbiFunction; nested?: GridPlusNestedDecoder }[];
}

/** Only known call layouts give bytes an unambiguous target. Never infer it from a selector alone. */
export function nestedCandidates(entry: AbiFunction, target: Hex, data: Hex) {
  const args = decodeFunctionData({ abi: [entry], data }).args ?? [];
  const selector = data.slice(0, 10).toLowerCase();
  if (entry.name === "multicall" && ["0xac9650d8", "0x5ae401dc", "0x1f0464d1"].includes(selector)) {
    const index = args.length - 1;
    const calls = args[index];
    if (entry.inputs[index]?.type === "bytes[]" && Array.isArray(calls) && calls.length && calls.length <= MAX_INNER_CALLS &&
        calls.every((call) => typeof call === "string" && /^0x[0-9a-f]{8}/i.test(call))) {
      return { index, target, calls: calls as Hex[] };
    }
  }
  // Safe CALL only. A DELEGATECALL runs in a different storage context.
  if (entry.name === "execTransaction" && selector === "0x6a761202" && args[3] === 0 &&
      entry.inputs[0]?.type === "address" && entry.inputs[2]?.type === "bytes" && args[2] !== "0x") {
    return { index: 2, target: args[0] as Hex, calls: [args[2] as Hex] };
  }
  return undefined;
}

export function validateNestedDecoder(entry: AbiFunction, target: Hex, data: Hex, nested: GridPlusNestedDecoder) {
  const expected = nestedCandidates(entry, target, data);
  if (!expected || expected.index !== nested.index || expected.target.toLowerCase() !== nested.target.toLowerCase() ||
      expected.calls.length !== nested.calls.length) throw new Error("Unexpected nested GridPlus target.");
  return nested.calls.map((call, i) => {
    if (call.data !== expected.calls[i]) throw new Error("Nested GridPlus calldata changed.");
    return selectGridPlusDecoderAbi([call.abi], call.data);
  });
}
