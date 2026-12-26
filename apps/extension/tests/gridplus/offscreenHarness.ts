import { Buffer } from "buffer";
import { loadModule } from "./loadModule";
import { Calldata, Constants } from "gridplus-sdk";
import * as viem from "viem";
import * as authorization from "../../src/chrome/gridplus/authorization";
import * as policy from "../../src/chrome/gridplus/decoder";
import * as relay from "../../src/lib/gridPlusRelay";

export async function offscreenHarness() {
  const state = { firmware: { major: 0, minor: 15, fix: 0 }, calls: [] as any[], failure: undefined as Error | undefined };
  class Client {
    getFwVersion() { return state.firmware; }
    async sign(request: unknown) { state.calls.push(request); if (state.failure) throw state.failure; return { sig: {} }; }
    getStateData() { return "{}"; }
    getActiveWallet() { return { uid: Buffer.alloc(32) }; }
  }
  const mocks: Record<string, unknown> = {
    buffer: { Buffer }, viem, "../chrome/gridplus/authorization": authorization, "gridplus-sdk": { Client, Calldata, Constants },
    "../chrome/gridplus/decoder": policy,
    "../lib/gridPlusRelay": relay,
    "../constants/externalUrls": { GRIDPLUS_RELAY_URL: "test" },
    "../chrome/gridplus/types": { GRIDPLUS_APP_NAME: "WalletChan" },
    "../app/buildFeatures": { GRIDPLUS_BUILD_ENABLED: true },
  };
  const loaded = await loadModule("../../src/offscreen/gridplusClient.ts", mocks);
  const run = (payload: viem.Hex, decoderAbi?: unknown, allowRawCalldata?: boolean, encodingType = 4, nested?: unknown, method = "sign") => loaded.handleGridPlusOffscreenMessage({
    type: "offscreen:gridplus", method, privateKey: "01".repeat(32), timeout: 120000,
    params: { data: { payload, decoderAbi, nested, allowRawCalldata, encodingType, curveType: 0, hashType: 1, signerPath: [1] } },
  });
  return { state, run, dispatch: loaded.handleGridPlusOffscreenMessage };
}

export function signTyped(h: Awaited<ReturnType<typeof offscreenHarness>>, payload: unknown) {
  return h.dispatch({
    type: "offscreen:gridplus", method: "sign", privateKey: "01".repeat(32), timeout: 120000,
    params: { currency: "ETH_MSG", data: { protocol: "eip712", payload, curveType: 0, hashType: 1,
      signerPath: [0x8000002c, 0x8000003c, 0x80000000, 0, 0] } },
  });
}
