import type { SwapRoute } from "@/constants/swapSubmission";
import { gridPlusTransactionRequires7702 } from "./executionPolicy";
import { createWalletClient, getAddress, getTypesForEIP712Domain, hashTypedData, http, keccak256,
  serializeTransaction, toHex, type Hex, type TransactionSerializable, type TypedData } from "viem";
import { RPC_URLS, VIEM_CHAINS, buildCustomViemChain } from "../../constants/chainRegistry";
import { getStoredResolvedChainById } from "../../lib/chains";
import { broadcastSerializedTransaction, type SignedTransaction } from "../localSigner";
import type { TransactionRequest } from "../localSigning/types";
import { assertGridPlus7702Firmware, gridPlusAuthorizationPayload, verifyGridPlusAuthorization, type GridPlusAuthorization } from "./authorization";
import { getTransactionCount } from "viem/actions";
import { recoverAuthorizationAddress } from "viem/utils";
import type { SignatureMethod } from "../requests/pendingSignatureStorage";
import type { GridPlusAccount } from "./types";
import { withGridPlusClient } from "./client";
import { gridPlusSdk } from "./sdk";
import { gridPlusPathIndices } from "./derivation";
import { reviewDeviceCall } from "./deviceReview";
import { assertGridPlusDecoderFits } from "./decoder";
import { verifyGridPlusDigest, verifyGridPlusMessage, verifyGridPlusTransaction } from "./verification";

export async function signGridPlusTypedDataForAccount(input: { opId: string; account: GridPlusAccount; expectedEpoch?: string; requires7702?: boolean; typedData: object; chainId: number }): Promise<Hex> {
  const supplied = input.typedData as { types: TypedData; primaryType: string; domain: Record<string, unknown>; message: Record<string, unknown> };
  const typedData = { ...supplied, types: { EIP712Domain: getTypesForEIP712Domain({ domain: supplied.domain }), ...supplied.types } };
  if (typedData.domain.chainId !== undefined && Number(typedData.domain.chainId) !== input.chainId) throw new Error("Typed data chain does not match the request.");
  const hash = hashTypedData(typedData as never);
  return withGridPlusClient(input, async (client, guard) => {
    const result = await client.sign({ currency: "ETH_MSG", data: {
      curveType: gridPlusSdk.signing.CURVES.SECP256K1, hashType: gridPlusSdk.signing.HASHES.KECCAK256,
      protocol: "eip712", payload: typedData as never,
      signerPath: gridPlusPathIndices(input.account.hdPath),
    } });
    const signature = await verifyGridPlusDigest(hash, result.sig, input.account.address);
    await guard();
    return signature;
  });
}

export async function signGridPlusSignatureRequest(input: { opId: string; account: GridPlusAccount; method: SignatureMethod; params: unknown[]; chainId: number }): Promise<Hex> {
  if (input.method === "eth_sign") throw new Error("eth_sign is not supported for GridPlus.");
  if (input.method === "eth_signTypedData_v3" || input.method === "eth_signTypedData_v4") {
    const raw = input.params[1];
    const typedData = typeof raw === "string" ? JSON.parse(raw) : raw;
    return signGridPlusTypedDataForAccount({ ...input, typedData });
  }
  if (input.method !== "personal_sign") throw new Error("Unsupported GridPlus signing method.");
  const raw = input.params[0];
  if (typeof raw !== "string") throw new Error("Invalid message.");
  const message = raw.startsWith("0x") ? raw as Hex : toHex(raw);
  return withGridPlusClient(input, async (client, guard) => {
    const result = await client.sign({ currency: "ETH_MSG", data: {
      curveType: gridPlusSdk.signing.CURVES.SECP256K1, hashType: gridPlusSdk.signing.HASHES.KECCAK256,
      protocol: "signPersonal", payload: message,
      signerPath: gridPlusPathIndices(input.account.hdPath),
    } });
    const signature = await verifyGridPlusMessage(message, result.sig, input.account.address);
    await guard();
    return signature;
  });
}

export async function signAndBroadcastGridPlusTransaction(input: {
  opId: string; account: GridPlusAccount; expectedEpoch?: string; requires7702?: boolean; tx: TransactionRequest & { nonce: number };
  gasOverrides?: { gasLimit: string; maxFeePerGas: string; maxPriorityFeePerGas: string };
  swapRoute?: SwapRoute;
  beforeBroadcast?: (prepared: { serializedTransaction: Hex; transactionHash: Hex }) => Promise<void | (() => void)>;
}): Promise<SignedTransaction> {
  if (input.tx.from.toLowerCase() !== input.account.address.toLowerCase()) throw new Error("Transaction signer mismatch.");
  const authorizations = input.tx.authorizationList;
  if (authorizations) {
    if (authorizations.length !== 1) throw new Error("Exactly one EIP-7702 authorization is required.");
    const auth = authorizations[0];
    gridPlusAuthorizationPayload({ contractAddress: auth.address as Hex, chainId: auth.chainId, nonce: auth.nonce });
    if (auth.chainId !== input.tx.chainId || auth.nonce !== input.tx.nonce + 1 ||
        (await recoverAuthorizationAddress({ authorization: auth })).toLowerCase() !== input.account.address.toLowerCase()) {
      throw new Error("EIP-7702 authorization does not match this transaction and account.");
    }
  }
  if (input.tx.type === "eip7702" && !authorizations) throw new Error("Missing EIP-7702 authorization.");
  const client = await gridPlusWalletClient(input.tx.chainId);
  const tx = input.gasOverrides ? { ...input.tx, gas: input.gasOverrides.gasLimit,
    maxFeePerGas: input.gasOverrides.maxFeePerGas, maxPriorityFeePerGas: input.gasOverrides.maxPriorityFeePerGas, gasPrice: undefined } : input.tx;
  const prepared = await client.prepareTransactionRequest({
    account: getAddress(input.account.address), chain: client.chain,
    to: tx.to ? getAddress(tx.to) : undefined, data: (tx.data || "0x") as Hex,
    value: BigInt(tx.value || "0"), nonce: tx.nonce,
    ...(authorizations ? { type: "eip7702", authorizationList: authorizations } : {}),
    ...(tx.gas ? { gas: BigInt(tx.gas) } : {}), ...(tx.gasPrice ? { gasPrice: BigInt(tx.gasPrice) } : {}),
    ...(tx.maxFeePerGas ? { maxFeePerGas: BigInt(tx.maxFeePerGas) } : {}),
    ...(tx.maxPriorityFeePerGas ? { maxPriorityFeePerGas: BigInt(tx.maxPriorityFeePerGas) } : {}),
  } as never);
  const transaction = { ...prepared } as Record<string, unknown>;
  delete transaction.account; delete transaction.chain; delete transaction.from;
  if (transaction.type !== "legacy" && transaction.type !== "eip1559" && transaction.type !== "eip7702") throw new Error("Unsupported GridPlus transaction type.");
  const serializable = transaction as TransactionSerializable;
  return signGridPlusEnvelope({
    ...input, requires7702: input.requires7702 || gridPlusTransactionRequires7702(input.tx),
    releasesTransaction: true,
  }, serializable, client, async (serializedTransaction, guard, beginEffect) => {
    const commit = await input.beforeBroadcast?.({ serializedTransaction, transactionHash: keccak256(serializedTransaction) });
    await guard();
    commit?.();
    beginEffect();
    const broadcast = await broadcastSerializedTransaction(client as never, serializedTransaction, { chainId: input.tx.chainId, swapRoute: input.swapRoute, supportsSyncSend: false });
    return { ...broadcast, signedGasLimit: serializable.gas };
  });
}

async function gridPlusWalletClient(chainId: number) {
  const resolved = await getStoredResolvedChainById(chainId);
  const rpc = resolved?.rpcUrl || RPC_URLS[chainId];
  if (!rpc) throw new Error("No RPC configured for this chain.");
  const chain = VIEM_CHAINS[chainId] || buildCustomViemChain(chainId,
    resolved?.name || `Chain ${chainId}`, rpc, resolved?.nativeCurrency, resolved?.explorer || undefined);
  return createWalletClient({ chain, transport: http(rpc, { timeout: 30_000 }) });
}

/** Exact, chain-bound child or parent transaction. Only the force-inclusion owner broadcasts. */
export async function signPreparedGridPlusTransaction(input: {
  opId: string; account: GridPlusAccount; transaction: TransactionSerializable; signal?: AbortSignal;
}): Promise<Hex> {
  const tx = input.transaction;
  if ((tx.type !== "legacy" && tx.type !== "eip1559") || tx.authorizationList) {
    throw new Error("Unsupported GridPlus force-inclusion transaction.");
  }
  if (!tx.chainId || !Number.isSafeInteger(tx.chainId) || tx.chainId < 1 || tx.nonce === undefined) {
    throw new Error("GridPlus requires a chain ID and nonce.");
  }
  const requires7702 = gridPlusTransactionRequires7702({
    from: input.account.address, to: tx.to, data: tx.data,
  });
  const client = await gridPlusWalletClient(tx.chainId);
  input.signal?.throwIfAborted();
  return signGridPlusEnvelope({ ...input, requires7702 }, tx, client, async signed => signed);
}

async function signGridPlusEnvelope<T>(
  input: { account: GridPlusAccount; opId: string; expectedEpoch?: string; requires7702: boolean; releasesTransaction?: boolean },
  serializable: TransactionSerializable,
  client: Awaited<ReturnType<typeof gridPlusWalletClient>>,
  finish: (signed: Hex, guard: () => Promise<void>, beginEffect: () => void) => Promise<T>,
): Promise<T> {
  const { chainId, nonce, authorizationList: authorizations } = serializable;
  if (!chainId || nonce === undefined) throw new Error("GridPlus requires a chain ID and nonce.");
  const payload = serializeTransaction(serializable);
  assertGridPlusDecoderFits((payload.length - 2) / 2);
  return withGridPlusClient(input, async (device, guard, beginEffect) => {
    if (authorizations) assertGridPlus7702Firmware(device.getFwVersion());
    const firmware = device.getFwVersion();
    const envelope = {
      signerPath: gridPlusPathIndices(input.account.hdPath), payload,
      curveType: gridPlusSdk.signing.CURVES.SECP256K1, hashType: gridPlusSdk.signing.HASHES.KECCAK256,
      encodingType: authorizations ? gridPlusSdk.signing.ENCODINGS.EIP7702_AUTH_LIST : gridPlusSdk.signing.ENCODINGS.EVM,
    };
    const review = !serializable.to || (serializable.data && serializable.data !== "0x")
      ? await reviewDeviceCall({
          chainId, from: input.account.address, to: serializable.to ? getAddress(serializable.to) as Hex : null,
          value: String(serializable.value ?? 0n), data: serializable.data ?? "0x", nonce,
          delegate: authorizations?.[0]?.address,
        }, firmware.major > 0 || firmware.minor >= 16, guard, undefined,
        async ({ abi, nested }) => {
          const valid = await device.request<boolean>("checkDecoder", { data: { ...envelope, decoderAbi: abi, nested } })
            .catch(() => false);
          if (valid !== true) throw new Error("GridPlus cannot display this decoder or payload. Signing stopped.");
        })
      : undefined;
    await guard();
    const result = await device.sign({ data: {
      ...envelope, decoderAbi: review?.decoderAbi, nested: review?.nested, allowRawCalldata: review?.allowRawCalldata,
    } });
    const serializedTransaction = await verifyGridPlusTransaction(serializable, result.sig, input.account.address);
    if ((result.tx && result.tx.replace(/^0x/, "").toLowerCase() !== serializedTransaction.slice(2).toLowerCase()) ||
        (result.txHash && result.txHash.toLowerCase() !== keccak256(serializedTransaction).toLowerCase())) throw new Error("Gridplus returned inconsistent transaction bytes.");
    await guard();
    if (review) await review.recheck();
    const liveNonce = await getTransactionCount(client, { address: getAddress(input.account.address), blockTag: "pending" });
    if (BigInt(liveNonce) > BigInt(nonce)) throw new Error("Transaction nonce changed during device approval. Review and try again.");
    await guard();
    return finish(serializedTransaction, guard, beginEffect);
  });
}

/** Internal authorization only; never exposed as a provider signature method. */
export async function signGridPlusAuthorization(input: { opId: string; account: GridPlusAccount; expectedEpoch?: string; authorization: GridPlusAuthorization }) {
  const payload = gridPlusAuthorizationPayload(input.authorization);
  return withGridPlusClient({ ...input, requires7702: !/^0x0{40}$/i.test(input.authorization.contractAddress) }, async (device, guard) => {
    assertGridPlus7702Firmware(device.getFwVersion());
    await guard();
    const result = await device.sign({ data: {
      signerPath: gridPlusPathIndices(input.account.hdPath), payload,
      curveType: gridPlusSdk.signing.CURVES.SECP256K1, hashType: gridPlusSdk.signing.HASHES.KECCAK256,
      encodingType: gridPlusSdk.signing.ENCODINGS.EIP7702_AUTH,
    } });
    const authorization = await verifyGridPlusAuthorization(input.authorization, result.sig, input.account.address);
    await guard();
    return authorization;
  });
}
