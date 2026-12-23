import { requireOrdinarySigner } from "../rescue/ordinarySigner";
import { keccak256, type Hex, type LocalAccount } from "viem";
import { privateKeyToAccount, toAccount } from "viem/accounts";
import type { RawForceInclusionAccount, RawForceInclusionAccountType } from "../accounts/accountTypePolicy";
import { getAccountById } from "../accountStorage";
import { getLocalPrivateKeyForAccount } from "../accounts/localKeyResolver";
import { getAuthCeremonyEpoch, isCurrentAuthCeremonyEpoch } from "../authTransition";
import { getPasswordType } from "../sessionCache";
import { cancelShell } from "../keycardShell/exchange";
import { cancelLedgerOperation } from "../ledger/offscreenBridge";
import { captureGridPlus7702Guard, isGridPlus7702Disabled, GRIDPLUS_7702_DISABLED_ERROR } from "../gridplus/executionPolicy";
import { cancelGridPlusOperation, captureGridPlusPairingGuard, ensureGridPlusSigningSession } from "../gridplus/client";
import { signPreparedGridPlusTransaction } from "../gridplus/signing";
import { ensureTrezorSigningSession } from "../trezor/session";
import { signPreparedTrezorTransaction } from "../trezor/signing";
import { cancelTrezorOperation } from "../trezor/offscreenBridge";
import { createTrezorOperationId } from "../trezor/operationId";
import { signPreparedLedgerTransaction } from "../ledger/signing";
import { ensureLedgerSigningSession } from "../ledger/session";
import { broadcastSerializedTransaction, prepareSignAndBroadcastTransaction } from "../localSigner";
import { WALLET_SECRET_OPERATION_LOCK_KEY, withStorageLock } from "../storageLock";

export interface RawForceInclusionSigner {
  account: LocalAccount;
  signChild: (request: Parameters<LocalAccount["signTransaction"]>[0]) => Promise<Hex>;
  broadcast: typeof prepareSignAndBroadcastTransaction;
  assertAvailable: () => Promise<void>;
}

/** Existing local confirmation already resolved and authorized this key. */
export function localForceInclusionSigner(key: Hex): RawForceInclusionSigner {
  const account = privateKeyToAccount(key);
  return {
    account,
    signChild: (request) => withStorageLock(WALLET_SECRET_OPERATION_LOCK_KEY, () => account.signTransaction(request)),
    broadcast: (client, tx, options) => prepareSignAndBroadcastTransaction(client, tx, {
      ...options, beforeBroadcast: async prepared => {
        await requireOrdinarySigner(account.address, options.chainId);
        await options.beforeBroadcast?.(prepared);
      },
    }),
    assertAvailable: async () => {},
  };
}

type FactoryInput<Type extends RawForceInclusionAccountType> = {
  account: Extract<RawForceInclusionAccount, { type: Type }>;
  opId: string;
  signal?: AbortSignal;
  requires7702?: boolean;
};
type SignerFactories = {
  [Type in RawForceInclusionAccountType]: (input: FactoryInput<Type>) => Promise<RawForceInclusionSigner>;
};

async function localFactory(input: { account: Extract<RawForceInclusionAccount, { type: "privateKey" | "seedPhrase" }>; opId: string; signal?: AbortSignal }) {
  const key = await getLocalPrivateKeyForAccount(input.account.id, "");
  if (!key) throw new Error("Unlock wallet to force inclusion");
  await requireOrdinarySigner(input.account.address);
  const signer = localForceInclusionSigner(key);
  const assertAvailable = bindAuthority(input.account, input.signal);
  return { ...signer, assertAvailable };
}

/** New raw-capable account types MUST implement this table, not just the UI gate. */
export const RAW_FORCE_INCLUSION_SIGNERS = {
  privateKey: localFactory,
  seedPhrase: localFactory,
  keycardShell: hardwareFactory,
  ledger: hardwareFactory,
  gridplus: hardwareFactory,
  trezor: hardwareFactory,
} satisfies SignerFactories;

async function hardwareFactory(input: FactoryInput<"keycardShell"> | FactoryInput<"ledger"> | FactoryInput<"gridplus"> | FactoryInput<"trezor">): Promise<RawForceInclusionSigner> {
  const { account: pinned, signal } = input;
  const ensureSession = {
    keycardShell: ensureLedgerSigningSession,
    ledger: ensureLedgerSigningSession,
    gridplus: ensureGridPlusSigningSession,
    trezor: ensureTrezorSigningSession,
  }[pinned.type];
  await ensureSession("");
  const assertAuthority = bindAuthority(pinned, signal, input.requires7702);
  const checkPairing = pinned.type === "gridplus" ? await captureGridPlusPairingGuard(pinned.deviceId) : undefined;
  const assertAvailable = async () => {
    if (checkPairing) await checkPairing();
    await assertAuthority();
  };
  const account = toAccount({
    address: pinned.address as Hex,
    signMessage: async () => { throw new Error("Transaction-only signing capability"); },
    signTypedData: async () => { throw new Error("Transaction-only signing capability"); },
    signTransaction: async (transaction) => {
      if (transaction.type === "eip7702" || transaction.authorizationList) {
        throw new Error("Force inclusion cannot sign a delegation authorization");
      }
      await assertAvailable();
      // Each SDK prompt has its own cancellation scope, including retries.
      const opId = pinned.type === "ledger" ? input.opId
        : pinned.type === "trezor" ? createTrezorOperationId() : crypto.randomUUID();
      const cancel = () => {
        const operation = pinned.type === "keycardShell" ? cancelShell(opId) : pinned.type === "ledger" ? cancelLedgerOperation(opId)
          : pinned.type === "trezor" ? cancelTrezorOperation(opId) : cancelGridPlusOperation(opId);
        void operation.catch(() => undefined);
      };
      signal?.addEventListener("abort", cancel, { once: true });
      try {
        const signed = pinned.type === "ledger" || pinned.type === "keycardShell"
          ? await signPreparedLedgerTransaction({ account: pinned, opId, transaction })
          : pinned.type === "trezor"
            ? await signPreparedTrezorTransaction({ account: pinned, opId, transaction })
            : await signPreparedGridPlusTransaction({ account: pinned, opId, transaction, signal });
        await assertAvailable();
        return signed;
      } finally {
        signal?.removeEventListener("abort", cancel);
      }
    },
  });
  return {
    account,
    assertAvailable,
    signChild: request => account.signTransaction(request),
    broadcast: async (client, request, options) => {
      // Never hold the wallet lock while waiting for hardware approval.
      const prepared = await client.prepareTransactionRequest(request as never);
      const serializedTransaction = await client.signTransaction(prepared as never);
      return withStorageLock(WALLET_SECRET_OPERATION_LOCK_KEY, async () => {
        await assertAvailable();
        await options.beforeBroadcast?.({ serializedTransaction, transactionHash: keccak256(serializedTransaction) });
        const result = await broadcastSerializedTransaction(client, serializedTransaction, options);
        return { ...result, signedGasLimit: prepared.gas };
      });
    },
  };
}

export function createRawForceInclusionSigner<Type extends RawForceInclusionAccountType>(
  input: FactoryInput<Type>,
): Promise<RawForceInclusionSigner> {
  // Preserve the mapped key/input relationship through the indexed dispatch.
  const factories: SignerFactories = RAW_FORCE_INCLUSION_SIGNERS;
  return (factories[input.account.type] as (value: FactoryInput<Type>) => Promise<RawForceInclusionSigner>)(input);
}

function bindAuthority(expected: RawForceInclusionAccount, signal?: AbortSignal, requires7702 = false) {
  const checkPreference = expected.type === "gridplus" && requires7702 ? captureGridPlus7702Guard(expected.id) : undefined;
  const epoch = getAuthCeremonyEpoch();
  return async () => {
    const current = await getAccountById(expected.id);
    if (signal?.aborted || !isCurrentAuthCeremonyEpoch(epoch) || !getPasswordType()) {
      throw new Error("Wallet authorization changed during signing");
    }
    if (!current || current.id !== expected.id || current.type !== expected.type || current.address.toLowerCase() !== expected.address.toLowerCase() ||
      ("deviceId" in expected && (!("deviceId" in current) || current.deviceId !== expected.deviceId ||
        current.hdPath !== expected.hdPath || current.hdIndex !== expected.hdIndex)) ||
      (expected.type === "gridplus" && (current.type !== "gridplus" || current.walletUid !== expected.walletUid))) {
      throw new Error("Signing account is no longer available");
    }
    checkPreference?.();
    if (checkPreference && isGridPlus7702Disabled(current)) throw new Error(GRIDPLUS_7702_DISABLED_ERROR);
  };
}
