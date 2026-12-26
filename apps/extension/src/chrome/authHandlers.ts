/** Stable authentication compatibility facade. */

export {
  checkHasVaultKeySystem,
  handleUnlockWallet,
  type UnlockWalletResult,
} from "./auth/walletUnlock";
export {
  decryptAllKeysWithVaultKey,
  hydrateAuthSessionFromVaultKeyBytes,
  type HydrateAuthSessionOptions,
} from "./auth/sessionHydration";
export { verifyMasterPassword } from "./auth/masterPasswordVerification";
export {
  handleRemoveAgentPassword,
  handleSetAgentPassword,
} from "./auth/agentFactorHandlers";
export {
  commitPreparedApiKeyUpdate,
  handleSaveApiKeyWithCachedPassword,
  prepareApiKeyUpdateWithCachedPassword,
  type PreparedApiKeyUpdate,
} from "./auth/bankrCredentialUpdate";
export { handleChangePassword } from "./auth/masterPasswordRotation";
