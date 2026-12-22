import { gridPlusFailure } from "../chrome/gridplus/errors";
import { GRIDPLUS_BUILD_ENABLED } from "../app/buildFeatures";
import { LedgerError, LedgerErrorCode } from "../chrome/ledger/errors";
import {
  handleLedgerOffscreenMessage,
  serializeLedgerError,
} from "./ledgerMessageHandler";
import { isTrustedHardwareBackgroundSender } from "./messageAuthorization";

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.target !== "walletchan-ledger-offscreen") return false;
  if (!isTrustedHardwareBackgroundSender(sender)) {
    sendResponse({
      ok: false,
      error: serializeLedgerError(
        new LedgerError(
          LedgerErrorCode.UNKNOWN,
          "Unauthorized Ledger bridge request.",
        ),
      ),
    });
    return false;
  }
  handleLedgerOffscreenMessage(message)
    .then(sendResponse)
    .catch((error) => {
      sendResponse({ ok: false, error: serializeLedgerError(error) });
    });
  return true;
});

// Pairing credentials must never use the extension-wide runtime message bus.
if (GRIDPLUS_BUILD_ENABLED) navigator.serviceWorker.addEventListener("message", (event) => {
  if (!(event.source instanceof ServiceWorker) ||
      event.source.scriptURL !== chrome.runtime.getURL("static/js/background.js") ||
      event.ports.length !== 1 || event.data?.target !== "walletchan-gridplus-offscreen") return;
  const port = event.ports[0];
  void import("./gridplusClient")
    .then(({ handleGridPlusOffscreenMessage }) => handleGridPlusOffscreenMessage(event.data))
    .then((result) => port.postMessage(result))
    .catch((error) => port.postMessage(gridPlusFailure(error)))
    .finally(() => port.close());
});
