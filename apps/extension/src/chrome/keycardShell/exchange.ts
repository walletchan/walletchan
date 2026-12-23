import { KEYCARD_SHELL_BUILD_ENABLED } from "../../app/buildFeatures";
import { recoverAddress, type Hex } from "viem";
import { getAuthCeremonyEpoch, isCurrentAuthCeremonyEpoch } from "../authTransition";
import { getPasswordType, isWalletUnlocked } from "../sessionCache";
import { decodeKeycardAccount } from "./identity";
import { buildShellRequest, parseShellSignature, type ShellRequest } from "./protocol";

type Signature = ReturnType<typeof parseShellSignature>;
interface Attempt {
  opId: string;
  tab?: number;
  port?: chrome.runtime.Port;
  attach(port: chrome.runtime.Port): void;
  cancel(reason: string): void;
}
let active: Attempt | undefined;
const route = () => chrome.runtime.getURL("index.html?route=keycard-sign");

// Called only for trusted wallet UI ports. The background creates the signing
// tab. Its first port exclusively owns this attempt, even across other reviews.
export function attachShellPort(port: chrome.runtime.Port) {
  if (!active || active.port || active.tab === undefined || port.sender?.tab?.id !== active.tab ||
      port.sender.url !== route() || port.sender.frameId !== 0) return port.disconnect();
  active.port = port;
  active.attach(port);
}

export async function cancelShell(opId: string) {
  if (active?.opId === opId) active.cancel("Keycard Shell signing cancelled.");
}

export async function requestShellSignature(request: ShellRequest, hash: Hex): Promise<Signature> {
  if (!KEYCARD_SHELL_BUILD_ENABLED) throw new Error("Keycard Shell requires the Chromium extension.");
  if (active) throw new Error("Finish the current Keycard Shell request first.");
  const epoch = getAuthCeremonyEpoch();
  const uuid = crypto.randomUUID();
  const account = decodeKeycardAccount(request.account);
  const payload = buildShellRequest(request, uuid);
  const deadline = Date.now() + 600_000;
  const valid = () => Date.now() < deadline && isCurrentAuthCeremonyEpoch(epoch) && isWalletUnlocked() && !!getPasswordType();
  if (!valid()) throw new Error("Unlock your wallet and try again.");
  return new Promise((resolve, reject) => {
    let checking = false;
    const finish = (result: Signature | Error) => {
      if (active !== attempt) return;
      active = undefined;
      clearInterval(watch);
      chrome.tabs.onRemoved.removeListener(removed);
      try {
        attempt.port?.postMessage(result instanceof Error ? { error: result.message } : { done: true });
      } catch { /* Tab closed. */ }
      if (result instanceof Error) reject(result);
      else resolve(result);
    };
    const attempt: Attempt = {
      opId: request.opId,
      cancel: reason => finish(new Error(reason)),
      attach(port) {
        port.onDisconnect.addListener(() => attempt.cancel("Keycard Shell signing closed."));
        port.onMessage.addListener(async input => {
          if (active !== attempt) return;
          if (input?.cancel) return attempt.cancel("Keycard Shell signing cancelled.");
          if (checking || typeof input?.signature !== "string") return;
          checking = true;
          try {
            const signature = parseShellSignature(input.signature, uuid, request);
            const signer = await recoverAddress({ hash, signature: { ...signature, v: BigInt(27 + signature.v) } });
            if (signer.toLowerCase() !== account.address.toLowerCase()) throw new Error("Signer mismatch");
            if (!valid()) return attempt.cancel("Review this request again. Wallet authorization expired.");
            finish(signature);
          } catch {
            if (active === attempt) port.postMessage({ retry: "Signature does not match. Check the card and scan this request’s signature." });
          } finally { checking = false; }
        });
        if (!valid()) return attempt.cancel("Review this request again.");
        port.postMessage({ payload, address: account.address, chainId: request.chainId, kind: request.kind });
      },
    };
    const removed = (id: number) => { if (id === attempt.tab) attempt.cancel("Keycard Shell signing closed."); };
    const watch = setInterval(() => {
      if (!valid()) attempt.cancel("Keycard Shell request expired. Return to WalletChan to review again.");
    }, 1000);
    active = attempt;
    chrome.tabs.onRemoved.addListener(removed);
    void chrome.tabs.create({ url: route(), active: true }).then(tab => {
      if (tab.id === undefined) throw new Error();
      attempt.tab = tab.id;
    }).catch(() => attempt.cancel("Could not open Keycard Shell signing."));
  });
}
