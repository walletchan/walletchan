import { resetWalletConnectForWalletReset } from "../../walletConnect/client";
import { invalidateAvatarImageCacheForWalletReset } from "../../avatarImageCache";
/** Hardware setup route composition; providers retain their own authority. */
import { routeGridPlusMessage as routeGridPlusTransport } from "../gridplusRouter";
import {
  handleAddLedgerAccounts,
  handleGetLedgerDevices,
  handleLedgerCancel,
  handleLedgerConnect,
  handleLedgerScan,
} from "../../ledger/accountHandlers";
import { createBackgroundLedgerMessageRouter } from "../ledgerRouter";
import {
  handleAddTrezorAccounts,
  handleGetTrezorDevices,
  handleTrezorCancel,
  handleTrezorConnect,
  handleTrezorScan,
} from "../../trezor/accountHandlers";
import { createBackgroundTrezorMessageRouter } from "../trezorRouter";
import { handleConfirmTransactionAsyncLedger, handleConfirmTransactionAsyncKeycardShell, handleConfirmTransactionAsyncGridPlus } from "../../ledger/transactionExecution";
import { handleConfirmTransactionAsyncTrezor } from "../../trezor/transactionExecution";

export const hardwareTransactionHandlers = { handleConfirmTransactionAsyncLedger, handleConfirmTransactionAsyncKeycardShell, handleConfirmTransactionAsyncTrezor, handleConfirmTransactionAsyncGridPlus };

export function composeHardwareRoutes() {
  const routeBackgroundLedgerMessage = createBackgroundLedgerMessageRouter({
    handleLedgerConnect,
    handleLedgerScan,
    handleLedgerCancel,
    handleAddLedgerAccounts,
    handleGetLedgerDevices,
  });
  const routeBackgroundTrezorMessage = createBackgroundTrezorMessageRouter({
    handleTrezorConnect,
    handleTrezorScan,
    handleTrezorCancel,
    handleAddTrezorAccounts,
    handleGetTrezorDevices,
  });

  const routeGridPlusMessage = (message: Record<string, unknown>, sender: chrome.runtime.MessageSender, respond: (value: unknown) => void) => routeGridPlusTransport(message, sender, respond, {
    retireIdentity: async () => { await resetWalletConnectForWalletReset(); }, invalidateCaches: invalidateAvatarImageCacheForWalletReset,
  });
  return { routeBackgroundLedgerMessage, routeBackgroundTrezorMessage, routeGridPlusMessage };
}
