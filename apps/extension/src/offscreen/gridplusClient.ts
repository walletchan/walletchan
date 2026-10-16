import { Client } from "gridplus-sdk";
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
      const result = await client.sign(params as Parameters<Client["sign"]>[0]);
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
