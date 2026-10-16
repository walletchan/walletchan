import { Buffer } from "buffer";
import { parseTransaction, toHex, toRlp, type Hex } from "viem";
import { assertGridPlusDecoderFits, selectGridPlusDecoderAbi } from "../chrome/gridplus/decoder";
import { Client, Calldata } from "gridplus-sdk";
import type { GridPlusSignRequest } from "../chrome/gridplus/sdk";
import { GRIDPLUS_RELAY_URL } from "../constants/externalUrls";
import { GRIDPLUS_APP_NAME } from "../chrome/gridplus/types";
import { GRIDPLUS_BUILD_ENABLED } from "../app/buildFeatures";

/** SDK transport only. Sender authorization is enforced before this function. */
let active = false;
export async function handleGridPlusOffscreenMessage(message: Record<string, unknown>) {
  if (active) throw new Error("Another Lattice operation is still in progress.");
  active = true;
  try { return await runGridPlusOffscreenMessage(message); }
  finally { active = false; }
}

async function runGridPlusOffscreenMessage(message: Record<string, unknown>) {
  if (!GRIDPLUS_BUILD_ENABLED || message.type !== "offscreen:gridplus" ||
      !Number.isSafeInteger(message.timeout) || (message.timeout as number) < 1 || (message.timeout as number) > 120_000) {
    throw new Error("Invalid GridPlus bridge request.");
  }
  const stateData = message.stateData;
  const privateKey = message.privateKey;
  if ((stateData !== undefined && (typeof stateData !== "string" || stateData.length > 8192)) ||
      (stateData === undefined && (typeof privateKey !== "string" || !/^[0-9a-f]{64}$/.test(privateKey)))) {
    throw new Error("Invalid GridPlus bridge credential.");
  }
  if (typeof stateData === "string") {
    const state = JSON.parse(stateData);
    if (state.name !== GRIDPLUS_APP_NAME || state.baseUrl !== GRIDPLUS_RELAY_URL ||
        typeof state.deviceId !== "string" || !/^[a-zA-Z0-9]{6}$/.test(state.deviceId) ||
        typeof state.privKey !== "string" || !/^[0-9a-f]{64}$/.test(state.privKey)) {
      throw new Error("Invalid GridPlus bridge state.");
    }
  }
  const client = new Client({ name: GRIDPLUS_APP_NAME, baseUrl: GRIDPLUS_RELAY_URL,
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
    case "sign": {
      const request = params as GridPlusSignRequest;
      const { decoderAbi, allowRawCalldata, ...data } = request.data;
      let decoder: Buffer | undefined;
      if (data.encodingType === 4) {
        const firmware = client.getFwVersion();
        if (!firmware || !Number.isInteger(firmware.major) || !Number.isInteger(firmware.minor) ||
            firmware.major < 0 || firmware.minor < 0 || (firmware.major === 0 && firmware.minor < 15)) {
          throw new Error("Update Lattice firmware to version 0.15.0 or later.");
        }
        if (typeof data.payload !== "string" || !/^0x(?:[0-9a-fA-F]{2})+$/.test(data.payload)) throw new Error("Invalid Lattice transaction payload.");
        const transaction = parseTransaction(data.payload as Hex);
        if (transaction.to && transaction.data && transaction.data !== "0x") {
          if (!decoderAbi && allowRawCalldata !== true) throw new Error("Contract decoding is required for Lattice signing.");
          if (decoderAbi) {
            const entry = selectGridPlusDecoderAbi([decoderAbi], transaction.data);
            const { def } = Calldata.EVM.parsers.parseSolidityJSONABI(transaction.data.slice(2, 10), [entry]);
            // GridPlus encodes its definition as RLP: strings are UTF-8, integers minimal big endian.
            type RlpValue = Hex | RlpValue[];
            const rlpValue = (value: unknown): RlpValue => {
              if (Array.isArray(value)) return value.map(rlpValue);
              if (typeof value === "string") return toHex(value);
              if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) return value === 0 ? "0x" : toHex(value);
              throw new Error("Invalid Lattice decoder definition.");
            };
            decoder = Buffer.from(toRlp(rlpValue(def) as never).slice(2), "hex");
            if (!decoder.length) throw new Error("Lattice decoder is empty.");
          }
        } else if (decoderAbi) throw new Error("Unexpected Lattice decoder.");
        assertGridPlusDecoderFits((data.payload.length - 2) / 2, decoder?.length);
      } else if (decoderAbi) throw new Error("Unsupported Lattice decoder request.");
      const result = await client.sign({ ...request, data: { ...data, ...(decoder ? { decoder } : {}) } } as Parameters<Client["sign"]>[0]);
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
