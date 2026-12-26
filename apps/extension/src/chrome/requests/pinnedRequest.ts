/**
 * Factories that construct pending request objects with the security-pinning
 * fields populated from a live `Account`. These are the ONLY supported way
 * to build a request that gets passed to `savePendingTxRequest` /
 * `savePendingSignatureRequest` / `savePendingBatchTxRequest`.
 *
 * The save functions accept the `Pinned*Request` types (where pinning fields
 * are required), so any creation site that doesn't go through these
 * factories — or otherwise fails to set `accountId` / `accountAddress` /
 * `accountType` — is a TypeScript error.
 *
 * Tx and signature factories accept impersonator accounts because their
 * requests are queued for review. Safe signatures are also review-only.
 * Signing helpers continue to exclude them;
 * the separate per-endpoint developer path may only submit an unsigned RPC
 * transaction.
 */

import type { Account } from "../types";
import type { PinnedTxRequest, PendingTxRequest } from "./pendingTxStorage";
import type {
  PinnedSignatureRequest,
  PendingSignatureRequest,
} from "./pendingSignatureStorage";
import type { PinnedBatchTxRequest, PendingBatchTxRequest } from "../erc5792Types";

export {
  isDirectSigningAccount as isRequestSigningAccount,
  type DirectSigningAccount as SigningAccount,
} from "../accounts/accountTypePolicy";

export type ProviderRequestAccount = Exclude<Account, { type: "safe" | "safeBunker" }>;

type Unpinned<T> = Omit<T, "accountId" | "accountAddress" | "accountType">;

function pinnedFields<T extends Account["type"]>(account: { id: string; address: string; type: T }) {
  return {
    accountId: account.id,
    accountAddress: account.address.toLowerCase(),
    accountType: account.type,
  };
}

export function pinnedTxRequest(
  account: ProviderRequestAccount,
  base: Unpinned<PendingTxRequest>,
): PinnedTxRequest {
  return {
    ...base,
    ...pinnedFields(account),
  };
}

export function pinnedSignatureRequest(
  account: Exclude<Account, { type: "safeBunker" }>,
  base: Unpinned<PendingSignatureRequest>,
): PinnedSignatureRequest {
  return {
    ...base,
    ...pinnedFields(account),
  };
}

export function pinnedBatchTxRequest(
  account: ProviderRequestAccount,
  base: Unpinned<PendingBatchTxRequest>,
): PinnedBatchTxRequest {
  return {
    ...base,
    ...pinnedFields(account),
  };
}
