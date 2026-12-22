import { requireOrdinarySigner } from "../rescue/ordinarySigner";
import { rescueOnly } from "@/chrome/rescue/policy";
import { getAccountById } from "../accountStorage";
import { getLocalPrivateKeyForAccount } from "../accounts/localKeyResolver";
import { isSafeExecutorAccount } from "../safe/accountTypePolicy";
import { ensureTrezorSigningSession } from "../trezor/session";
import { signPreparedTrezorTransaction } from "../trezor/signing";
import { createTrezorOperationId } from "../trezor/operationId";
import { createLocalSignerClient } from "../localSigning/client";
import { secureHttpTransport } from "../network/rpcClient";
import { WALLET_SECRET_OPERATION_LOCK_KEY, withStorageLock } from "../storageLock";
import { broadcastBunkerBytes } from "./broadcast";
import { signPreparedLedgerTransaction } from "../ledger/signing";
import { ensureLedgerSigningSession } from "../ledger/session";
import { getNextNonce, resetNonce } from "../forceInclusion/nonceManager";
import type { GasOverrides } from "../transactions/localExecution";
import { createWalletClient, keccak256, type Hex, type TransactionSerializable } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import type { BunkerAccess } from "./access";

export async function bunkerPayer(id: string, expected?: string) {
  const account = await getAccountById(id);
  if (account?.compromised) throw new Error(rescueOnly);
  if (!account || !isSafeExecutorAccount(account) || (expected && account.address.toLowerCase() !== expected)) throw new Error("Choose a private-key, seed-phrase, Ledger or Trezor gas payer");
  return account;
}
export async function submitBunkerOuter(input: {
  chainId: number; id: string; payerId: string; payerAddress: Hex; to: Hex; data: Hex; rpc: string;
  gas: GasOverrides; current: BunkerAccess;
  beforeBroadcast: (prepared: { serializedTransaction: Hex; transactionHash: Hex }) => Promise<void>;
}) {
  input.current(); const payer = await bunkerPayer(input.payerId, input.payerAddress);
  const tx = { chainId: input.chainId, from: payer.address, to: input.to, value: "0", data: input.data,
    gas: input.gas.gasLimit, maxFeePerGas: input.gas.maxFeePerGas, maxPriorityFeePerGas: input.gas.maxPriorityFeePerGas };
  const beforeBroadcast = async (p: { serializedTransaction: Hex; transactionHash: Hex }) => {
    input.current(); const live = await bunkerPayer(payer.id, input.payerAddress);
    if (live.type !== payer.type || ((payer.type === "ledger" || payer.type === "trezor") && ((live.type !== "ledger" && live.type !== "trezor") || live.deviceId !== payer.deviceId || live.hdPath !== payer.hdPath))) throw new Error("Gas payer changed");
    await input.beforeBroadcast(p); input.current();
  };
  if (payer.type === "ledger" || payer.type === "trezor") {
    if (payer.type === "ledger") await ensureLedgerSigningSession("");
    else await ensureTrezorSigningSession("");
    input.current();
    const nonce = await getNextNonce(payer.address, input.chainId);
    let persisted = false;
    try {
      const client = createWalletClient({ transport: secureHttpTransport(input.rpc, { timeout: 15000, retryCount: 0 }) });
      const transaction: TransactionSerializable = { type: "eip1559", chainId: input.chainId, to: input.to,
        data: input.data, value: 0n, nonce, gas: BigInt(input.gas.gasLimit), maxFeePerGas: BigInt(input.gas.maxFeePerGas), maxPriorityFeePerGas: BigInt(input.gas.maxPriorityFeePerGas) };
      const raw = payer.type === "ledger"
        ? await signPreparedLedgerTransaction({ account: payer, opId: `bunker:${input.id}`, transaction })
        : await signPreparedTrezorTransaction({ account: payer, opId: createTrezorOperationId(), transaction });
      return await withStorageLock(WALLET_SECRET_OPERATION_LOCK_KEY, async () => {
        await beforeBroadcast({ serializedTransaction: raw, transactionHash: keccak256(raw) }); persisted = true;
        input.current(); return broadcastBunkerBytes(client, raw);
      });
    } catch (error) { if (!persisted) resetNonce(payer.address, input.chainId); throw error; }
  }
  const key = await getLocalPrivateKeyForAccount(payer.id, ""); input.current();
  if (!key) throw new Error("Unlock the gas payer account");
  if (privateKeyToAccount(key).address.toLowerCase() !== payer.address.toLowerCase()) throw new Error("Gas payer key does not match account");
  const { client } = createLocalSignerClient(input.chainId, key, input.rpc);
  return withStorageLock(WALLET_SECRET_OPERATION_LOCK_KEY, async () => {
    await requireOrdinarySigner(payer.address, input.chainId);
    input.current();
    const prepared = await client.prepareTransactionRequest({ type: "eip1559", chainId: input.chainId, parameters: ["nonce"], to: input.to, data: input.data, value: 0n,
      gas: BigInt(tx.gas), maxFeePerGas: BigInt(tx.maxFeePerGas), maxPriorityFeePerGas: BigInt(tx.maxPriorityFeePerGas) });
    const raw = await client.signTransaction(prepared);
    await beforeBroadcast({ serializedTransaction: raw, transactionHash: keccak256(raw) });
    input.current(); return broadcastBunkerBytes(client, raw);
  });
}
