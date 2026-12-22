import {
  formatTransactionRequest,
  keccak256,
  parseTransaction,
  recoverTransactionAddress,
  stringToHex,
  toHex,
  type Hex,
  type TransactionSerializedEIP7702,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { BNB_RESCUE_SIMULATION_RPC } from "@/constants/externalUrls";
import { fetchJsonBounded } from "../network/boundedHttp";
import { readClient } from "./network";
import { contracts } from "./contracts";
import { privateRescueEndpoint, defaultRescueRelay, rescueRelayLabel, rescueRelays, type RescueRelay } from "./capabilities";
import { RescueError } from "./policy";

type Guard = () => void | Promise<void>;

function signedEnvelope(raw: Hex, chainId: number): TransactionSerializedEIP7702 {
  const tx = parseTransaction(raw);
  if (
    tx.type !== "eip7702" ||
    tx.chainId !== chainId ||
    !tx.r ||
    !tx.s ||
    tx.to?.toLowerCase() !== contracts.DelegationManager.toLowerCase() ||
    !tx.data ||
    tx.value ||
    tx.authorizationList?.length !== 1 ||
    tx.authorizationList[0].chainId !== chainId ||
    tx.authorizationList[0].address.toLowerCase() !== contracts.EIP7702StatelessDeleGatorImpl.toLowerCase()
  )
    throw new RescueError("Unexpected rescue envelope or chain.");
  return raw as TransactionSerializedEIP7702;
}

// Private simulation and submission only use the fixed relay endpoints below.
async function request(
  endpoint: string,
  method: string,
  params: unknown[],
  guard: Guard,
  auth?: ReturnType<typeof privateKeyToAccount>,
) {
  const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method, params });
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (auth) {
    const signature = await auth.signMessage({ message: keccak256(stringToHex(body)) });
    headers["X-Flashbots-Signature"] = auth.address + ":" + signature;
  }
  await guard();
  const { response, data } = await fetchJsonBounded(
    endpoint,
    { method: "POST", body, headers },
    { timeoutMs: 8000, maxBytes: 512 * 1024 },
  );
  if (
    !response.ok ||
    !data ||
    typeof data !== "object" ||
    !("id" in data) ||
    data.id !== 1 ||
    "error" in data ||
    !("result" in data)
  )
    throw new Error("Invalid relay response");
  return data.result;
}

function flashbots(raw: Hex, block: bigint, chainId: number, hash: Hex) {
  const endpoint = privateRescueEndpoint(chainId);
  // Fresh relay identity. Never use a wallet key for HTTP.
  const auth = privateKeyToAccount(generatePrivateKey());
  const maxBlock = block + 4n;
  return {
    maxBlock,
    async simulate(guard: Guard) {
      const result = await request(
        endpoint,
        "eth_callBundle",
        [
          {
            txs: [raw],
            blockNumber: toHex(block + 1n),
            stateBlockNumber: toHex(block),
          },
        ],
        guard,
        auth,
      );
      if (
        !result ||
        typeof result !== "object" ||
        !("results" in result) ||
        !("stateBlockNumber" in result) ||
        result.stateBlockNumber !== Number(block) ||
        !Array.isArray(result.results) ||
        result.results.length !== 1
      )
        return false;
      const row = result.results[0];
      return (
        row?.txHash === hash &&
        !row.error &&
        !row.revert &&
        Number.isSafeInteger(row.gasUsed) &&
        row.gasUsed > 0
      );
    },
    async send(guard: Guard) {
      const result = await request(
        endpoint,
        "eth_sendPrivateTransaction",
        [
          {
            tx: raw,
            maxBlockNumber: toHex(maxBlock),
            preferences: { fast: false, privacy: { hints: ["hash"] } },
          },
        ],
        guard,
        auth,
      );
      return result === hash;
    },
  };
}

function bnb(raw: TransactionSerializedEIP7702, block: bigint) {
  // BNB Chain has sub-second blocks. The limit is measured from the pinned
  // snapshot so a slow simulation cannot extend the private submission window.
  const maxBlock = block + 80n;
  return {
    maxBlock,
    async simulate(guard: Guard) {
      const tx = parseTransaction(raw);
      const from = await recoverTransactionAddress({ serializedTransaction: raw });
      const call = { ...formatTransactionRequest({ ...tx, from }), chainId: toHex(56) };
      // Only the 48 Club simulation endpoint sees the signed authorization and
      // grant. The payer's outer signature is withheld until bundle submission.
      const result = await request(
        BNB_RESCUE_SIMULATION_RPC,
        "eth_simulateV1",
        [
          { validation: true, returnFullTransactions: true, blockStateCalls: [{ calls: [call] }] },
          toHex(block),
        ],
        guard,
      );
      if (!Array.isArray(result) || result.length !== 1) return false;
      const row = result[0];
      if (
        row?.number !== toHex(block + 1n) ||
        !Array.isArray(row.calls) ||
        row.calls.length !== 1 ||
        !Array.isArray(row.transactions) ||
        row.transactions.length !== 1
      )
        return false;
      const simulated = row.transactions[0];
      const outcome = row.calls[0];
      const auth = call.authorizationList?.[0];
      const returned = simulated?.authorizationList;
      return (
        outcome?.status === "0x1" &&
        !outcome.error &&
        /^0x[1-9a-f][0-9a-f]*$/.test(outcome.gasUsed) &&
        simulated?.type === "0x4" &&
        simulated.chainId === call.chainId &&
        simulated.from?.toLowerCase() === from.toLowerCase() &&
        simulated.to === call.to &&
        simulated.nonce === call.nonce &&
        simulated.input === call.data &&
        simulated.gas === call.gas &&
        simulated.maxFeePerGas === call.maxFeePerGas &&
        simulated.maxPriorityFeePerGas === call.maxPriorityFeePerGas &&
        simulated.value === "0x0" &&
        !!auth &&
        Array.isArray(returned) &&
        returned.length === 1 &&
        Object.entries(auth).every(([key, value]) => returned[0]?.[key] === value)
      );
    },
    async send(guard: Guard) {
      const result = await request(
        privateRescueEndpoint(56),
        "eth_sendBundle",
        [
          {
            txs: [raw],
            maxBlockNumber: Number(maxBlock),
            noMerge: true,
          },
        ],
        guard,
      );
      // This is a bundle ID. Receipt polling always uses the local transaction hash.
      return typeof result === "string" && /^0x[0-9a-fA-F]{64}$/.test(result);
    },
  };
}

// Public routes are selected before review. They can never be reached as a
// retry from a private route. Re-resolve the pinned RPC before each disclosure.
function publicRpc(
  raw: TransactionSerializedEIP7702,
  block: bigint,
  chainId: number,
  rpc: string,
  hash: Hex,
) {
  async function currentClient() {
    const current = await readClient(chainId);
    if (current.rpc !== rpc || current.relay !== "public") throw new RescueError("Network RPC changed. Review again.");
    return current.client;
  }
  return {
    maxBlock: undefined,
    async simulate(guard: Guard) {
      const from = await recoverTransactionAddress({ serializedTransaction: raw });
      const call = {
        ...formatTransactionRequest({ ...parseTransaction(raw), from }),
        chainId: toHex(chainId),
      };
      const client = await currentClient();
      await guard();
      // Only the authorization and exact, payer-bound grant are needed for
      // eth_call. Withhold the payer signature until the record is durable.
      const result = await client.request({ method: "eth_call", params: [call, toHex(block)] });
      return result === "0x";
    },
    async send(guard: Guard) {
      const client = await currentClient();
      await guard();
      const result = await client.request(
        { method: "eth_sendRawTransaction", params: [raw] },
        { retryCount: 0 },
      );
      return result === hash;
    },
  };
}

export function rescueSubmission(
  raw: Hex,
  block: bigint,
  chainId = 1,
  relay: RescueRelay = defaultRescueRelay(chainId),
  reviewedRpc?: string,
) {
  if (!rescueRelays(chainId).includes(relay) || block < 1n || block > BigInt(Number.MAX_SAFE_INTEGER) - 80n)
    throw new RescueError("Rescue route unavailable.");
  const verified = signedEnvelope(raw, chainId);
  const hash = keccak256(verified);
  function selectRoute() {
    if (relay === "public") {
      if (!reviewedRpc) throw new RescueError("Review the public RPC before sending.");
      return publicRpc(verified, block, chainId, reviewedRpc, hash);
    }
    return relay === "48club" ? bnb(verified, block) : flashbots(verified, block, chainId, hash);
  }
  const route = selectRoute();
  let simulated = false;
  let consumed = false;
  return {
    hash,
    maxBlock: route.maxBlock,
    async simulate(guard: Guard) {
      if (consumed) throw new RescueError("Submission already attempted.");
      simulated = false;
      const ok = await route.simulate(guard).catch(() => false);
      if (!ok)
        throw new RescueError(
          rescueRelayLabel(relay) + " could not simulate this rescue. No submission requested. Review again.",
        );
      simulated = true;
    },
    async send(guard: Guard) {
      if (!simulated || consumed) throw new RescueError("Simulation required.");
      consumed = true;
      return route.send(guard);
    },
  };
}
