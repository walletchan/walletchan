import {
  createPublicClient,
  erc20Abi,
  erc721Abi,
  erc1155Abi,
  getAddress,
  type Address,
  type PublicClient,
} from "viem";
import { getStoredResolvedChainById } from "@/lib/chains";
import { buildHistoryGasData } from "../history/receiptGasData";
import { secureHttpTransport } from "../network/rpcClient";
import { allowsImpersonatedTransactions } from "../network/impersonatedRpcPolicy";
import { configuredRescueRelay, supportsRescueChain, type RescueRelay } from "./capabilities";
import { contracts, matchesRescueRuntime } from "./contracts";
import { checkedRead, payerFundsMessage, readFailure } from "./errors";
import { quoteRescueGas, type GasChoice } from "./guidedGas";
import { snapshotReads } from "./snapshotReads";
import { transfer, type Asset, type Call, type Holding } from "./envelope";
import { measureBatchCalls } from "../gas/batchInjection";
import { assetId, isRescueEoaCode, RescueError, type RescueRecord } from "./policy";

export async function readClient(chainId = 1) {
  if (!supportsRescueChain(chainId)) throw new RescueError("Rescue is unavailable on this network.");
  const network = await getStoredResolvedChainById(chainId);
  if (
    !network ||
    network.hidden ||
    network.isCustom ||
    !network.rpcUrl ||
    (await allowsImpersonatedTransactions(chainId, network.rpcUrl))
  )
    throw new RescueError("Enable the selected network and choose a non-developer RPC.");
  const client = createPublicClient({
    cacheTime: 0,
    ccipRead: false,
    transport: secureHttpTransport(network.rpcUrl, { timeout: 9000, retryCount: 0 }),
  });
  const connected = await checkedRead(client.getChainId(), "Can’t connect to this network. Try another RPC.");
  if (connected !== chainId) throw new RescueError("This RPC connects to a different network. Choose another RPC.");
  return { client, rpc: network.rpcUrl, relay: configuredRescueRelay(chainId, network.rescueUseRpc) };
}

export async function holding(client: PublicClient, address: Address, a: Asset, blockNumber: bigint) {
  const base = { address: a.token, blockNumber };
  switch (a.kind) {
    case "native":
      return client.getBalance({ address, blockNumber });
    case "erc20":
      return client.readContract({ ...base, abi: erc20Abi, functionName: "balanceOf", args: [address] });
    case "erc721":
      return (
        await client.readContract({ ...base, abi: erc721Abi, functionName: "ownerOf", args: [BigInt(a.id)] })
      ).toLowerCase() === address.toLowerCase()
        ? 1n
        : 0n;
    case "erc1155":
      return client.readContract({
        ...base,
        abi: erc1155Abi,
        functionName: "balanceOf",
        args: [address, BigInt(a.id)],
      });
  }
}

export async function snapshot(
  source: Address,
  payer: Address,
  recipient: Address,
  assets: Asset[],
  chainId = 1,
  minimums?: Holding[],
  phase?: "review" | "confirm",
  fees?: GasChoice,
  sponsoredCalls?: Call[],
  expectedRelay?: RescueRelay,
) {
  const { client, rpc, relay } = await readClient(chainId);
  if (expectedRelay && relay !== expectedRelay) throw new RescueError("Submission route changed. Review again.");
  const block = await checkedRead(client.getBlock(), "Can’t get the latest block. Refresh or switch RPCs.");
  const blockNumber = block.number;
  if (
    block.baseFeePerGas == null ||
    (block.baseFeePerGas === 0n && (chainId === 1 || chainId === 11155111)) ||
    Math.abs(Number(block.timestamp) - Date.now() / 1000) > 60
  )
    throw new RescueError("Can’t get current gas prices from this RPC. Refresh or switch RPCs.");
  const payerReceives = payer.toLowerCase() === recipient.toLowerCase();
  const [delegate, payerCode, destinationCode, sourceNonce, pendingSource, payerNonce, pendingPayer, balance] =
    await checkedRead(snapshotReads(rpc, client, [
      (c) => c.getCode({ address: source, blockNumber }),
      (c) => c.getCode({ address: payer, blockNumber }),
      (c) => payerReceives ? Promise.resolve(undefined) : c.getCode({ address: recipient, blockNumber }),
      (c) => c.getTransactionCount({ address: source, blockNumber }),
      (c) => c.getTransactionCount({ address: source, blockTag: "pending" }),
      (c) => c.getTransactionCount({ address: payer, blockNumber }),
      (c) => c.getTransactionCount({ address: payer, blockTag: "pending" }),
      (c) => checkedRead(c.getBalance({ address: payer, blockNumber }), "Can’t check the gas payer’s balance. Refresh or switch RPCs."),
    ]), "Can’t check the selected accounts. Refresh or switch RPCs.");
  if (sourceNonce !== pendingSource)
    throw new RescueError("The compromised account has a pending transaction. Wait for it to finish, then refresh.");
  if (payerNonce !== pendingPayer)
    throw new RescueError("The gas payer has a pending transaction. Wait or choose another payer.");
  if (!isRescueEoaCode(delegate)) throw new RescueError("This account can’t sign a rescue. Choose a different account.");
  if (!isRescueEoaCode(payerCode)) throw new RescueError("Contract accounts can’t pay for a rescue.");

  // Keep the review editable even when the current payer is unfunded.
  const networkTip = phase !== "confirm" && relay === "public"
    ? await checkedRead(client.estimateMaxPriorityFeePerGas(), "Can’t get the gas price. Refresh or switch RPCs.",
        balance === 0n ? payerFundsMessage(chainId) : undefined)
    : undefined;
  const recipientCode = payerReceives ? payerCode : destinationCode;
  const quote = (measured?: bigint) => quoteRescueGas(
    chainId, relay, assets, block.baseFeePerGas!, networkTip, balance, fees,
    sponsoredCalls, measured, !!recipientCode && recipientCode !== "0x",
  );
  let guidedFees = phase === "review" ? quote() : undefined;
  const payerIssue = guidedFees?.insufficientFunds ? payerFundsMessage(chainId) : undefined;
  const names = Object.keys(contracts) as (keyof typeof contracts)[];
  const runtimes = await checkedRead(snapshotReads(rpc, client, names.map((name) =>
    (c: PublicClient) => c.getCode({ address: contracts[name], blockNumber }),
  )), "Can’t check the rescue contracts. Refresh or switch RPCs.", payerIssue);
  if (runtimes.some((code, index) => !code || !matchesRescueRuntime(names[index], chainId, code)))
    throw readFailure("Can’t verify the rescue contracts on this network. Try another RPC.", payerIssue);
  // A claim or swap may produce assets the source does not hold yet. Require
  // exactly the reviewed postconditions, in order, before using their amounts.
  if (
    minimums &&
    (minimums.length !== assets.length ||
      minimums.some(
        (m, i) =>
          assetId(m) !== assetId(assets[i]) ||
          !/^[1-9]\d{0,77}$/.test(m.amount) ||
          BigInt(m.amount) >= 1n << 256n ||
          (m.kind === "erc721" && m.amount !== "1"),
      ))
  )
    throw new RescueError("Invalid recipient minimum.");
  // Only confirmation stores the recipient baseline for receipt verification.
  // Get fresh values in that snapshot, never the ones seen while reviewing.
  const reads = (address: Address) => assets.map((asset) => (c: PublicClient) => {
    // A forwarded ERC-721 may be minted by the request, so ownerOf can revert
    // before execution. Verify ownership of this exact ID after inclusion.
    if (minimums && asset.kind === "erc721" && address === recipient) return Promise.resolve(0n);
    if (asset.kind === "native" && address === recipient && payerReceives) return Promise.resolve(balance);
    return holding(c, address, asset, blockNumber);
  });
  const sourceReads = minimums ? [] : reads(source);
  const values = await checkedRead(snapshotReads(rpc, client, [
    ...sourceReads,
    ...(phase === "review" ? [] : reads(recipient)),
  ]), "Can’t check the selected assets. Refresh or try them one at a time.", payerIssue);
  const amounts = minimums ? minimums.map((m) => BigInt(m.amount)) : values.slice(0, sourceReads.length);
  const before = values.slice(sourceReads.length);
  if (amounts.some((v) => !v)) throw readFailure("A selected asset is no longer in this wallet. Go back and update your selection.", payerIssue);
  const holdings = assets.map(({ kind, token, id }, i) => ({ kind, token, id, amount: amounts[i].toString() }));
  if (phase === "review" && relay === "public" && balance > 0n) {
    const calls = sponsoredCalls ?? holdings.map((asset) => transfer(source, recipient, asset));
    const result = await measureBatchCalls(client, source, calls, blockNumber).catch(() => null);
    if (result?.allSuccess && result.gasUsedPerCall.every((gas) => gas > 0n))
      guidedFees = quote(result.gasUsedPerCall.reduce((total, gas) => total + gas, 0n));
  }
  return {
    rpc,
    blockNumber,
    baseFee: block.baseFeePerGas,
    relay,
    networkTip,
    guidedFees,
    delegate: delegate && delegate !== "0x" ? "0x" + delegate.slice(8) : "",
    payerCode,
    recipientCode,
    sourceNonce,
    payerNonce,
    balance,
    assets: holdings,
    before: before.map(String),
  };
}

export async function outcome(record: RescueRecord) {
  const { client } = await readClient(record.chainId);
  const receipt = await client.getTransactionReceipt({ hash: record.hash }).catch((error) => {
    if (error.name === "TransactionReceiptNotFoundError") return null;
    throw error;
  });
  const head = await client.getBlockNumber();
  if (!receipt && record.relay === "public")
    return Date.now() / 1000 > record.expires ? "Grant expired · inclusion unverified" : "Awaiting inclusion";
  if (!receipt)
    return record.maxBlock && head > BigInt(record.maxBlock) + 2n
      ? "Window closed · inclusion unverified"
      : "Awaiting inclusion";

  if (
    !receipt.blockHash ||
    receipt.transactionHash.toLowerCase() !== record.hash.toLowerCase() ||
    receipt.from.toLowerCase() !== record.payer.toLowerCase() ||
    receipt.to?.toLowerCase() !== contracts.DelegationManager.toLowerCase() ||
    (await client.getBlock({ blockNumber: receipt.blockNumber })).hash !== receipt.blockHash
  )
    return "Inclusion unverified · checking again…";
  if (receipt.status !== "success") return "Reverted · check current delegation";
  if (head < receipt.blockNumber + 2n) return "Included · verifying receipt";
  if (!record.assets.length) return "Transaction included · verify the outcome in Activity";
  // If the payer is also the native recipient, its balance delta includes
  // both execution gas and any separately charged rollup data fee.
  const fees = buildHistoryGasData(receipt, record.chainId);
  const payerCost = receipt.gasUsed * receipt.effectiveGasPrice + BigInt(fees.l1Fee ?? 0);
  const checks = await Promise.all(
    record.assets.map(async (asset, i) => {
      const gas = asset.kind === "native" && record.recipient === record.payer ? payerCost : 0n;
      const after = await holding(
        client,
        getAddress(record.recipient),
        { ...asset, token: getAddress(asset.token) },
        receipt.blockNumber,
      );
      return after + gas >= BigInt(record.before[i]) + BigInt(asset.amount);
    }),
  );
  return checks.every(Boolean) ? "Assets received" : "Included · check destination balances";
}
