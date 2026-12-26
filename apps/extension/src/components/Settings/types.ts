export type SettingsTab =
  | "gasTank"
  | "main"
  | "about"
  | "security"
  | "data"
  | "addressBook"
  | "connectedDapps"
  | "chains"
  | "changePassword"
  | "autoLock"
  | "agentPassword"
  | "biometricUnlock"
  | "privacyRecovery"
  | "privacyBackup"
  | "appearance"
  | "accounts"
  | "explorerEnhancements"
  | "swapSuggestions"
  | "ensBrowsing"
  | "clearSigning"
  | "activityHistory"
  | "clearSignatureHistory"
  | "clearTxHistory";

export type LeafId =
  | "gasTank"
  | "about"
  | "appearance"
  | "changePassword"
  | "agentPassword"
  | "biometricUnlock"
  | "privacyRecovery"
  | "autoLock"
  | "addressBook"
  | "connectedDapps"
  | "chains"
  | "swapSuggestions"
  | "ensBrowsing"
  | "clearSigning"
  | "activityHistory"
  | "clearSignatureHistory"
  | "clearTxHistory"
  | "resetNonce"
  | "clearChatHistory";

export type LeafGroup = "security" | "data" | null;

export interface LeafEntry {
  id: LeafId;
  title: string;
  subtitle: string;
  keywords: string[];
  group: LeafGroup;
}

export type ActionLeafId = "resetNonce" | "clearChatHistory";
export type NavigableLeafId = Exclude<LeafId, ActionLeafId>;
export interface RowContext {
  isDarkTheme: boolean;
  chainStripBg: string;
  chainStripFg: string;
  passwordType: "master" | "agent" | null;
  isAgentPasswordEnabled: boolean;
  isPasskeyUnlockEnabled: boolean;
  onNavigate: (id: NavigableLeafId) => void;
  onAction: (id: ActionLeafId) => void;
}
