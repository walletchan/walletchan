import { gridPlusRequestError } from "./errors";
import type { AbiFunction } from "viem";
import { sendGridPlusOffscreen } from "./offscreenTransport";

export interface GridPlusSignResult { sig?: unknown; tx?: string; txHash?: string }
export interface GridPlusSignRequest {
  currency?: "ETH_MSG";
  data: { signerPath: number[]; payload: unknown; protocol?: "signPersonal" | "eip712";
    curveType?: number; hashType?: number; encodingType?: number; decoderAbi?: AbiFunction; nested?: import("./decoder").GridPlusNestedDecoder; allowRawCalldata?: boolean };
}

/** Only authenticated background -> offscreen messages carry transient SDK state. */
function createGridPlusClient(privateKey: string, relayUrl?: string) {
  let stateData: string | undefined;
  let walletUid = "";
  let firmware = { major: 0, minor: 0, fix: 0 };
  const client = {
    timeout: 120_000,
    async request<T>(method: string, params: unknown): Promise<T> {
      const response = await sendGridPlusOffscreen({
        target: "walletchan-gridplus-offscreen", type: "offscreen:gridplus", method, params, relayUrl,
        privateKey: stateData ? undefined : privateKey, stateData, timeout: client.timeout,
      }) as { ok?: boolean; code?: unknown; stateData?: string; walletUid: string; firmware: typeof firmware; payload: T };
      if (response?.ok === false) throw gridPlusRequestError(response.code);
      if (response?.ok !== true || (method === "connect" && typeof response.payload !== "boolean") ||
          typeof response.stateData !== "string" || response.stateData.length > 8192) {
        throw gridPlusRequestError(undefined);
      }
      stateData = response.stateData;
      walletUid = response.walletUid;
      firmware = response.firmware;
      return response.payload as T;
    },
    connect: (deviceId: string) => client.request<boolean>("connect", deviceId),
    pair: (code: string) => client.request<unknown>("pair", code.toUpperCase()),
    fetchActiveWallet: () => client.request<unknown>("wallet", null),
    getAddresses: (params: { startPath: number[]; n: number }) => client.request<string[]>("addresses", params),
    sign: (params: GridPlusSignRequest) => client.request<GridPlusSignResult>("sign", params),
    getWalletUid: () => walletUid,
    getFwVersion: () => firmware,
  };
  return client;
}

export const gridPlusSdk = {
  create: createGridPlusClient,
  signing: { CURVES: { SECP256K1: 0 }, HASHES: { KECCAK256: 1 }, ENCODINGS: { EVM: 4, EIP7702_AUTH: 6, EIP7702_AUTH_LIST: 7 } },
};
export type GridPlusClient = ReturnType<typeof createGridPlusClient>;
