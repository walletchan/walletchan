/** Only the empty handshake goes through runtime messaging. Never broadcast the payload on failure. */
export const ACCOUNT_CHANNEL = "walletchan-private-account";
export const ACCOUNT_CHANNEL_TIMEOUT = 150_000;
const privateTypes = new Set([
  "initializeOnboardingCredential", "gridPlusCompleteOnboarding", "gridPlusPair", "gridPlusReconnect",
  "walletConnectAccount", "addKeycardShellAccounts", "addPrivateKeyAccount", "addSeedPhraseGroup", "previewSeedAddresses", "saveSeedPhraseOnly", "addBankrAccount",
]);

export function isPrivateAccountMessage(message: unknown): message is Record<string, unknown> {
  const type = (message as { type?: unknown } | null)?.type;
  return typeof type === "string" && privateTypes.has(type);
}

const unavailable = () => new Error("Could not contact the wallet securely. Reopen WalletChan and try again.");

export async function sendPrivateAccountMessage<T = any>(message: Record<string, unknown>): Promise<T> {
  if (!isPrivateAccountMessage(message)) throw unavailable();
  const { ticket } = await chrome.runtime.sendMessage({ type: ACCOUNT_CHANNEL }) ?? {};
  if (typeof ticket !== "string" || !ticket) throw unavailable();

  // Firefox MV3 has an event page. Chromium uses the extension's registered worker.
  const firefox = location.protocol === "moz-extension:";
  const page = firefox ? await new Promise<Window | undefined>(resolve =>
    chrome.runtime.getBackgroundPage(resolve)) : null;
  const worker = firefox ? null : (await navigator.serviceWorker.getRegistration())?.active;
  if (firefox ? !page : worker?.scriptURL !== chrome.runtime.getURL("static/js/background.js")) throw unavailable();

  const { port1, port2 } = new MessageChannel();
  return new Promise<T>((resolve, reject) => {
    const close = () => { clearTimeout(timer); port1.close(); };
    const fail = () => { close(); reject(unavailable()); };
    const timer = setTimeout(fail, ACCOUNT_CHANNEL_TIMEOUT);
    port1.onmessageerror = fail;
    port1.onmessage = ({ data }) => {
      close();
      if (data == null) reject(unavailable());
      else resolve(data);
    };
    try {
      const request = { type: ACCOUNT_CHANNEL, ticket, message };
      if (page) page.postMessage(request, location.origin, [port2]);
      else worker!.postMessage(request, [port2]);
    } catch { fail(); }
  });
}

/** Mixed account flows share this choice. A transport failure never falls back to sendMessage. */
export function sendAccountMessage<T = any>(message: Record<string, unknown>): Promise<T> {
  if (isPrivateAccountMessage(message)) return sendPrivateAccountMessage<T>(message);
  return chrome.runtime.sendMessage(message);
}
