/** Stable account-storage facade. */

export {
  findNonImpersonatorAccountByAddress,
  getAccountById,
  getAccounts,
  normalizeEvmAccountAddress,
  reorderAccounts,
  updateAccountDisplayName,
} from "./accounts/repository";
export {
  clearAllTabAccounts,
  clearTabAccount,
  getActiveAccount,
  getActiveAccountId,
  getTabAccount,
  getTabAccounts,
  setActiveAccountId,
  setTabAccount,
} from "./accounts/selectionStorage";
export {
  addBankrAccount,
  addBankrAccountWithCredentialUpdate,
  updateBankrAccountAddressWithCredentialUpdate,
  validateBankrAccountAddressUpdate,
} from "./accounts/bankrStorage";
export {
  addImpersonatorAccount,
  addPrivateKeyAccount,
  clearAllAccounts,
  removeAccount,
} from "./accounts/localStorage";
export {
  addSeedPhraseAccount,
  convertToSeedPhraseAccount,
} from "./accounts/seedStorage";
export {
  addSeedGroup,
  confirmSeedGroupBackup,
  getSeedGroups,
  removeSeedGroup,
  renameSeedGroup,
  updateSeedGroupCount,
} from "./accounts/seedGroupStorage";
