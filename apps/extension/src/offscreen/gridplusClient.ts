import { Buffer } from "buffer";
import { concatHex, hashDomain, hashStruct, hashTypedData, keccak256, parseTransaction, toHex, toRlp, type Hex, type TypedDataDefinition } from "viem";
import { MAX_NESTED_DEPTH, MAX_INNER_CALLS, type GridPlusNestedDecoder, assertGridPlusDecoderFits, selectGridPlusDecoderAbi, validateNestedDecoder } from "../chrome/gridplus/decoder";
import { assertGridPlus7702Firmware, validateGridPlusAuthorizationPayload } from "../chrome/gridplus/authorization";
import { Client, Calldata, Constants } from "gridplus-sdk";
import type { GridPlusSignRequest } from "../chrome/gridplus/sdk";
import { normalizeGridPlusRelay } from "../lib/gridPlusRelay";
import { GRIDPLUS_RELAY_URL } from "../constants/externalUrls";
import { GRIDPLUS_APP_NAME } from "../chrome/gridplus/types";
import { GRIDPLUS_BUILD_ENABLED } from "../app/buildFeatures";

// SDK 4.0.0 strips every array dimension but only iterates once. Walk just
// the signed schema so an unrelated type cannot disable structured review.
function hasNestedArray({ types, primaryType }: TypedDataDefinition): boolean {
  const reachable = new Set(["EIP712Domain", primaryType]);
  for (const name of reachable) {
    for (const { type } of types[name] ?? []) {
      if (type.includes("][")) return true;
      const base = type.split("[", 1)[0];
      if (Object.prototype.hasOwnProperty.call(types, base)) reachable.add(base);
    }
  }
  return false;
}

function nestedArrayPreimage(typed: TypedDataDefinition): Hex | undefined {
  if (!hasNestedArray(typed)) return;
  const { types, primaryType, domain = {}, message } = typed;
  const digest = hashTypedData(typed);
  const separator = hashDomain({ domain, types });
  const body = hashStruct({ data: message, primaryType, types });
  const preimage = concatHex(["0x1901", separator, body]);
  if (keccak256(preimage) !== digest) throw new Error("GridPlus typed data digest mismatch.");
  return preimage;
}

/** SDK transport only. Sender authorization is enforced before this function. */
let active = false;
export async function handleGridPlusOffscreenMessage(message: Record<string, unknown>) {
  if (active) throw new Error("Another Gridplus operation is still in progress.");
  active = true;
  try { return await runGridPlusOffscreenMessage(message); }
  finally { active = false; }
}

async function runGridPlusOffscreenMessage(message: Record<string, unknown>) {
  if (!GRIDPLUS_BUILD_ENABLED || message.type !== "offscreen:gridplus" ||
      !Number.isSafeInteger(message.timeout) || (message.timeout as number) < 1 || (message.timeout as number) > 120_000) {
    throw new Error("Invalid GridPlus bridge request.");
  }
  const baseUrl = normalizeGridPlusRelay(message.relayUrl) ?? GRIDPLUS_RELAY_URL;
  const stateData = message.stateData;
  const privateKey = message.privateKey;
  if ((stateData !== undefined && (typeof stateData !== "string" || stateData.length > 8192)) ||
      (stateData === undefined && (typeof privateKey !== "string" || !/^[0-9a-f]{64}$/.test(privateKey)))) {
    throw new Error("Invalid GridPlus bridge credential.");
  }
  if (typeof stateData === "string") {
    const state = JSON.parse(stateData);
    if (state.name !== GRIDPLUS_APP_NAME || state.baseUrl !== baseUrl ||
        typeof state.deviceId !== "string" || !/^[a-zA-Z0-9]{6}$/.test(state.deviceId) ||
        typeof state.privKey !== "string" || !/^[0-9a-f]{64}$/.test(state.privKey)) {
      throw new Error("Invalid GridPlus bridge state.");
    }
  }
  const client = new Client({ name: GRIDPLUS_APP_NAME, baseUrl,
    privKey: privateKey as string | undefined, stateData: stateData as string | undefined,
    timeout: message.timeout as number, retryCount: 0, skipRetryOnWrongWallet: true });
  // Restored SDK state may contain these options. Always reset the deadline.
  client.timeout = message.timeout as number;
  const params = message.params;
  let payload: unknown;
  switch (message.method) {
    case "connect":
      if (typeof params !== "string" || !/^[a-zA-Z0-9]{6}$/.test(params)) throw new Error("Invalid device ID.");
      payload = await client.connect(params); break;
    case "pair":
      if (typeof params !== "string" || !/^[a-zA-Z0-9]{6,8}$/.test(params)) throw new Error("Invalid pairing code.");
      payload = await client.pair(params); break;
    case "wallet": await client.fetchActiveWallet(); payload = null; break;
    case "addresses": payload = await client.getAddresses(params as Parameters<Client["getAddresses"]>[0]); break;
    case "checkDecoder":
    case "sign": {
      const request = params as GridPlusSignRequest;
      const { decoderAbi, nested, allowRawCalldata, ...data } = request.data;
      if (nested && !decoderAbi) throw new Error("Missing outer decoder.");
      let decoder: Buffer | undefined;
      if (data.encodingType === 6 || data.encodingType === 7) {
        assertGridPlus7702Firmware(client.getFwVersion());
        if (data.curveType !== 0 || data.hashType !== 1 || request.currency || data.protocol ||
            typeof data.payload !== "string" || !/^0x(?:[0-9a-fA-F]{2})+$/.test(data.payload)) throw new Error("Invalid EIP-7702 device request.");
        assertGridPlusDecoderFits((data.payload.length - 2) / 2);
        if (data.encodingType === 6) validateGridPlusAuthorizationPayload(data.payload as Hex);
      }
      if (data.encodingType === 4 || data.encodingType === 7) {
        const firmware = client.getFwVersion();
        if (!firmware || !Number.isInteger(firmware.major) || !Number.isInteger(firmware.minor) ||
            firmware.major < 0 || firmware.minor < 0 || (firmware.major === 0 && firmware.minor < 15)) {
          throw new Error("Update Gridplus firmware to version 0.15.0 or later.");
        }
        if (typeof data.payload !== "string" || !/^0x(?:[0-9a-fA-F]{2})+$/.test(data.payload)) throw new Error("Invalid Gridplus transaction payload.");
        const transaction = parseTransaction(data.payload as Hex);
        if (data.encodingType === 7) {
          if (transaction.type !== "eip7702" || transaction.authorizationList?.length !== 1 ||
              transaction.authorizationList[0].chainId !== transaction.chainId ||
              transaction.authorizationList[0].nonce !== (transaction.nonce ?? 0) + 1) throw new Error("Invalid EIP-7702 transaction envelope.");
        } else if (transaction.type !== "legacy" && transaction.type !== "eip1559") throw new Error("Invalid EVM transaction encoding.");
        if (transaction.to && transaction.data && transaction.data !== "0x") {
          if (!decoderAbi && allowRawCalldata !== true) throw new Error("Contract decoding is required for Gridplus signing.");
          if (decoderAbi) {
            const entry = selectGridPlusDecoderAbi([decoderAbi], transaction.data);
            let remaining = MAX_INNER_CALLS;
            const compile = (fn: typeof entry, target: Hex, bytes: Hex, group?: GridPlusNestedDecoder, depth = 0): ReturnType<typeof Calldata.EVM.parsers.parseSolidityJSONABI>["def"] => {
              const { def } = Calldata.EVM.parsers.parseSolidityJSONABI(bytes.slice(2, 10), [fn]);
              if (!group) return def;
              if (depth >= MAX_NESTED_DEPTH || (remaining -= group.calls.length) < 0) {
                throw new Error("GridPlus nested decoder exceeds limits.");
              }
              const entries = validateNestedDecoder(fn, target, bytes, group);
              const defs = entries.map((child, index) => {
                const call = group.calls[index];
                return compile(child, group.target, call.data, call.nested, depth + 1);
              });
              const replacements = fn.inputs.map((param, index) => index !== group.index ? null
                : param.type === "bytes[]" ? defs : defs[0]);
              Calldata.EVM.processors.replaceNestedDefs(def, replacements);
              return def;
            };
            if (nested && firmware.major === 0 && firmware.minor < 16) throw new Error("Nested decoding requires firmware 0.16.0.");
            const def = compile(entry, transaction.to as Hex, transaction.data, nested);
            // GridPlus encodes its definition as RLP: strings are UTF-8, integers minimal big endian.
            type RlpValue = Hex | RlpValue[];
            const rlpValue = (value: unknown): RlpValue => {
              if (Array.isArray(value)) return value.map(rlpValue);
              if (typeof value === "string") return toHex(value);
              if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) return value === 0 ? "0x" : toHex(value);
              throw new Error("Invalid Gridplus decoder definition.");
            };
            decoder = Buffer.from(toRlp(rlpValue(def) as never).slice(2), "hex");
            if (!decoder.length) throw new Error("Gridplus decoder is empty.");
          }
        } else if (decoderAbi) throw new Error("Unexpected Gridplus decoder.");
        assertGridPlusDecoderFits((data.payload.length - 2) / 2, decoder?.length);
      } else if (decoderAbi) throw new Error("Unsupported Gridplus decoder request.");
      if (message.method === "checkDecoder") {
        if (!decoder?.length) throw new Error("Missing GridPlus decoder");
        payload = true;
        break;
      }
      // Choose the representation before prompting. Never retry a declined or failed request.
      const preimage = request.currency === "ETH_MSG" && data.protocol === "eip712"
        ? nestedArrayPreimage(data.payload as TypedDataDefinition) : undefined;
      const signingRequest = preimage ? { data: {
        signerPath: data.signerPath, payload: preimage,
        curveType: Constants.SIGNING.CURVES.SECP256K1, hashType: Constants.SIGNING.HASHES.KECCAK256,
        encodingType: Constants.SIGNING.ENCODINGS.NONE,
      } } : { ...request, data: { ...data, ...(decoder ? { decoder } : {}) } };
      const result = await client.sign(signingRequest as Parameters<Client["sign"]>[0]);
      payload = { sig: result.sig, tx: result.tx, txHash: result.txHash }; break;
    }
    default: throw new Error("Invalid GridPlus bridge operation.");
  }
  // Chrome messages are JSON encoded: explicitly normalize SDK buffers/bigints.
  const normalized = JSON.parse(JSON.stringify(payload, (_key, value) => {
    if (typeof value === "bigint") return Number(value);
    return value;
  }));
  return { ok: true, payload: normalized, stateData: client.getStateData(),
    walletUid: client.getActiveWallet()?.uid?.toString("hex") ?? "", firmware: client.getFwVersion() };
}
