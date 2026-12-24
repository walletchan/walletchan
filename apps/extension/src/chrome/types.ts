/**
 * Account types and vault structures for multi-account support
 */

/** New types also require an explicit row in accounts/accountTypePolicy.ts. */
export type AccountType =
  | "walletConnect"
  | "bankr"
  | "privateKey"
  | "seedPhrase"
  | "ledger" | "keycardShell"
  | "trezor"
  | "gridplus"
  | "impersonator"
  | "safe"
  | "safeBunker";

/**
 * Password type for unlock sessions
 * - master: Full access including private key reveal
 * - agent: Normal operations only, no private key reveal
 */
export type PasswordType = "master" | "agent";

export type RescueRelay = "flashbots" | "48club" | "public";

export interface BaseAccount {
  id: string;           // UUID
  type: AccountType;
  address: string;      // 0x...
  compromised?: true;
  rescuePayerId?: string;
  rescueLastRecipient?: string;
  /** Legacy development builds only. New submissions use rescuePayerId on every chain. */
  rescuePayers?: Record<number, string>;
  /** Per-chain submission guards. Transaction details live in Activity. */
  rescueWindows?: Record<number, { payer: string; expires: number; requestId?: string }>;
  displayName?: string; // Optional display name (ENS or custom)
  createdAt: number;    // Timestamp
}

export interface WalletConnectAccount extends BaseAccount {
  type: "walletConnect";
  sessionBinding: string;
}

export interface BankrAccount extends BaseAccount {
  type: "bankr";
}

export interface PrivateKeyAccount extends BaseAccount {
  type: "privateKey";
}

export interface SeedPhraseAccount extends BaseAccount {
  type: "seedPhrase";
  seedGroupId: string;
  derivationIndex: number;
}

export interface LedgerAccount extends BaseAccount {
  type: "ledger";
  deviceId: string;
  hdPath: string;
  hdIndex: number;
}

export interface KeycardShellAccount extends BaseAccount {
  type: "keycardShell";
  deviceId: string; // Four-byte master fingerprint in lowercase hex
  hdPath: string;
  hdIndex: number;
}

export interface LedgerDevice {
  label: string;
  model: string;
  addedAt: number;
}

export interface TrezorAccount extends BaseAccount {
  type: "trezor";
  deviceId: string;
  hdPath: string;
  hdIndex: number;
}

export interface TrezorDevice {
  label: string;
  model: string;
  addedAt: number;
}

export interface GridPlusAccount extends BaseAccount {
  type: "gridplus";
  /** Account-wide opt-out. Missing preserves existing enabled behavior. */
  eip7702Disabled?: boolean;
  /** Opaque local pairing ID, distinct from the relay device ID. */
  deviceId: string;
  walletUid: string;
  hdPath: string;
  hdIndex: number;
}

export interface ImpersonatorAccount extends BaseAccount {
  type: "impersonator";
}

/**
 * A Safe account has no WalletChan-owned secret. Current owner capabilities
 * and chain-specific authority live in the Safe domain and are revalidated
 * before every approval or execution effect.
 */
export interface SafeAccount extends BaseAccount {
  type: "safe";
}

/** Standard Safe derived from a shared saved phrase; pending deployment cannot execute. */
export interface SafeBunkerAccount extends BaseAccount {
  type: "safeBunker";
  deploymentPending?: true;
  chainId: number;
  derivationVersion: 2;
  bunkerId: string;
  seedGroupId: string;
}

export type Account =
  | WalletConnectAccount
  | BankrAccount
  | PrivateKeyAccount
  | SeedPhraseAccount
  | LedgerAccount
  | KeycardShellAccount
  | TrezorAccount
  | GridPlusAccount
  | ImpersonatorAccount
  | SafeAccount
  | SafeBunkerAccount;

/**
 * Seed group metadata (stored alongside accounts)
 */
export interface SeedGroup {
  id: string;
  name: string; // "Seed #1", "Seed #2"
  createdAt: number;
  accountCount: number;
  /** Present only for a newly created wallet whose phrase has not been backed up. */
  backupPending?: true;
}

/**
 * Encrypted private key entry stored in chrome.storage.local
 * Uses ox Keystore format with scrypt KDF
 */
export interface VaultEntry {
  id: string;           // Account ID (matches Account.id)
  keystore: object;     // ox Keystore.Keystore (encrypted)
}

/**
 * Decrypted private key entry - only exists in background.ts memory
 * NEVER stored or transmitted outside background worker
 */
export interface DecryptedEntry {
  id: string;           // Account ID
  privateKey: `0x${string}`;
}

/**
 * Vault structure stored in chrome.storage.local
 */
export interface Vault {
  version: 1;
  entries: VaultEntry[];
}
