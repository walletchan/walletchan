import { resolveSwapRoute } from "@/constants/swapSubmission";
import {
  getAddress, keccak256, parseTransaction, recoverTransactionAddress, serializeTransaction,
  type Hex, type SignedAuthorization, type TransactionSerialized,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { BASE } from "./policy";
import { CHAIN_REGISTRY } from "@/constants/chainRegistry";
import { getStoredResolvedChainById } from "@/lib/chains";
import { prepareAtomicAuthorization } from "../eoaExecution/authorization";
import { eoaExecutionSigner, type EoaExecutionSigner } from "../eoaExecution/signer";
import { broadcastSerializedTransaction } from "../localSigning/transactionBroadcast";
import { requireOrdinarySigner } from "../rescue/ordinarySigner";
import { WALLET_SECRET_OPERATION_LOCK_KEY, withStorageLock } from "../storageLock";
import { resolveLocalTransactionKey } from "../transactions/localKeyRecovery";
import type { GroupGas } from "@/constants/gasTank";
import type { validateOriginal, RefillReview } from "./refillReview";
import { assertTank } from "./snapshot";

type Source = Awaited<ReturnType<typeof validateOriginal>>;
type Plan = {pending:RefillReview["pending"]; group?:RefillReview["group"]; gas:GroupGas; nonce:number};
function envelopes({pending,group,gas,nonce}:Plan) {
  const review = group?.review;
  const txs = review?.kind === "swap" && review.sequential ? review.entries.map(e => e.tx) : [pending.tx];
  if ((gas.legs?.length ?? 1) !== txs.length) throw Error("Swap steps changed");
  return txs.map((tx,i) => {
    const fees = gas.legs?.[i] ?? gas;
    return {chainId:pending.tx.chainId, nonce:nonce+i, to:getAddress(tx.to!), data:(tx.data || "0x") as Hex,
      value:BigInt(tx.value || 0), gas:BigInt(fees.gasLimit), maxFeePerGas:BigInt(fees.maxFeePerGas),
      maxPriorityFeePerGas:BigInt(fees.maxPriorityFeePerGas)};
  });
}

// Only this phase has access to a key. Never persist the signer or an independent authorization.
export async function signLocalRefill(q:RefillReview, gas:GroupGas, source:Source) {
  const {account,nonce,rpcUrl} = source;
  if (account.type !== "seedPhrase" && account.type !== "privateKey") throw Error("No eligible account");
  const key = await resolveLocalTransactionKey(account,"");
  if (!key.ok) throw Error("Master access required");
  const signer = privateKeyToAccount(key.privateKey);
  if (signer.address !== getAddress(q.pending.tx.from)) throw Error("Sender changed");
  const chainId = q.pending.tx.chainId;
  await requireOrdinarySigner(signer.address,chainId);
  await assertTank(q.tank);
  const delegation = q.group?.review.delegation;
  const setup = delegation?.needsAuth && await prepareAtomicAuthorization({
    signer:eoaExecutionSigner(key.privateKey), address:signer.address as Hex, chainId, txNonce:nonce,
    delegate:getAddress(delegation.delegate) as Hex, needsAuthorization:true, reviewed:true, rpcUrl,
  });
  const signed: Hex[] = [];
  for (const tx of envelopes({...q,gas,nonce})) {
    if (Date.now() >= q.expiresAt) throw Error("Quote expired");
    signed.push(await signer.signTransaction(setup && setup.authorizationList
      ? {...tx,type:"eip7702",authorizationList:setup.authorizationList}
      : {...tx,type:"eip1559"}));
  }
  await assertTank(q.tank);
  return signed;
}

function changed(): never { throw Error("Signed transaction changed"); }

// Existing executors still own nonce reservation, source authorization, receipts and failure handling.
// This adapter can only release the reviewed bytes, in order, once. It has no signing capability.
export async function approvedSigner(job:Plan & {expiresAt:number}, source:Source, signed:Hex[],
  checkCheckpoint:()=>Promise<void>):Promise<EoaExecutionSigner> {
  const expected = envelopes(job);
  const address = getAddress(job.pending.tx.from);
  const delegation = job.group?.review.delegation;
  if (!Array.isArray(signed) || signed.length !== expected.length) changed();
  let authorization: SignedAuthorization | undefined;
  for (const [i,tx] of expected.entries()) {
    const raw = signed[i] as TransactionSerialized;
    const parsed = parseTransaction(raw);
    if (!parsed.r || !parsed.s || parsed.yParity === undefined) changed();
    const sig = {r:parsed.r,s:parsed.s,yParity:parsed.yParity};
    if (delegation?.needsAuth) {
      if (parsed.type !== "eip7702" || parsed.authorizationList.length !== 1 || expected.length !== 1) changed();
      authorization = parsed.authorizationList[0];
      if (authorization.chainId !== tx.chainId || authorization.nonce !== tx.nonce+1 ||
          getAddress(authorization.address) !== getAddress(delegation.delegate)) changed();
    }
    const bytes = authorization
      ? serializeTransaction({...tx,type:"eip7702",authorizationList:[authorization]},sig)
      : serializeTransaction({...tx,type:"eip1559"},sig);
    if (bytes !== raw || await recoverTransactionAddress({serializedTransaction:bytes}) !== address) changed();
  }
  let index = 0;
  return {
    signTypedData: async () => changed(),
    async signAuthorization(input) {
      if (!authorization || input.chainId !== authorization.chainId || input.nonce !== authorization.nonce ||
          getAddress(input.contractAddress) !== getAddress(authorization.address)) changed();
      return authorization;
    },
    async signAndBroadcast(tx,rpc,_,before) {
      const item = expected[index];
      if (!item || !before || rpc !== source.rpcUrl || tx.chainId !== item.chainId || tx.nonce !== item.nonce ||
          getAddress(tx.from) !== address || !tx.to || getAddress(tx.to) !== item.to ||
          tx.data.toLowerCase() !== item.data.toLowerCase() || BigInt(tx.value) !== item.value ||
          BigInt(tx.gas!) !== item.gas || BigInt(tx.maxFeePerGas!) !== item.maxFeePerGas ||
          BigInt(tx.maxPriorityFeePerGas!) !== item.maxPriorityFeePerGas ||
          (authorization ? tx.authorizationList?.length !== 1 || tx.authorizationList[0] !== authorization : tx.authorizationList)) changed();
      const raw = signed[index++];
      const attempt = () => withStorageLock(WALLET_SECRET_OPERATION_LOCK_KEY,async () => {
        const chain = await getStoredResolvedChainById(tx.chainId);
        if (!chain || chain.rpcUrl !== rpc || chain.isCustom || (chain.hidden && tx.chainId !== BASE)) changed();
        await requireOrdinarySigner(address,item.chainId);
        await checkCheckpoint();
        if (Date.now() >= job.expiresAt) throw Error("Review expired");
        // Only a missing or lagging read can return null. No effect callback
        // or broadcast has run at that point. Never retry a send error.
        if (!job.group || item.nonce !== job.nonce) {
          const current = await source.client.getTransactionCount({
            address:address as Hex, blockTag:"pending",
          }).catch(() => undefined);
          if (current === undefined || current < item.nonce) return null;
          if (current !== item.nonce) throw Error("The account nonce changed. Review the transaction again.");
          await checkCheckpoint();
          if (Date.now() >= job.expiresAt) throw Error("Review expired");
        }
        const review = job.group?.review;
        const swapRoute = review?.kind === "swap" ? resolveSwapRoute(item.chainId, review.entries, chain) : undefined;
        const commit = await before({serializedTransaction:raw,transactionHash:keccak256(raw)});
        commit?.();
        if (Date.now() >= job.expiresAt) throw Error("Review expired");
        const result = await broadcastSerializedTransaction(source.client,raw,{chainId:item.chainId,
          swapRoute,
          supportsSyncSend:!authorization && !!CHAIN_REGISTRY.find(c=>c.chainId===item.chainId)?.supportsSyncSend});
        return {...result,signedGasLimit:item.gas};
      });
      // Release the wallet lock between attempts. Never extend the approval.
      let delay = 600;
      for (;;) {
        const result = await attempt();
        if (result !== null) return result;
        const remaining = job.expiresAt - Date.now();
        if (remaining <= 0) throw Error("Review expired");
        await new Promise(resolve => setTimeout(resolve, Math.min(delay, remaining)));
        delay = Math.min(delay * 2, 4000);
      }
    },
  };
}
