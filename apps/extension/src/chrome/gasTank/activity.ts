import { MAINNET_CHAIN_REGISTRY } from "@/constants/chainRegistry";
import { readBridgeRefund } from "./bridgeRefund";
import { formatUnits } from "viem";
import { BungeeStatusCode, TERMINAL_STATUS_CODES } from "@walletchan/shared/bungee";
import { getTxHistoryPage, updateTxInHistory, type CompletedTransaction } from "../txHistoryStorage";
import { fetchRawTransactionReceipt } from "../history/receiptTransport";
import { BASE } from "./policy";
import { tankCredit } from "./fundingProof";
import { PREFIX } from "./execute";
import { assertTank, type Tank } from "./snapshot";

export async function fundingRow(tx: CompletedTransaction, tank: Tank) {
  const meta = tx.swapMeta!.tankFunding!;
  const bridge = tx.bridge;
  const code = bridge?.bungeeStatusCode;
  const hash = bridge ? bridge.destinationTxHash : tx.txHash;
  let status = tx.status === "processing" ? "pending" : tx.status;
  let amount = meta.output;
  const reported = code === BungeeStatusCode.REFUNDED;
  let refund = reported && meta.refund?.hash === bridge?.refundTxHash ? meta.refund : undefined;
  if (status === "success") {
    if (bridge && reported) {
      status = "failed";
      if (!refund && bridge.refundTxHash && meta.input) {
        await assertTank(tank);
        refund = await readBridgeRefund(tx);
        if (refund) {
          await assertTank(tank);
          await updateTxInHistory(tx.id,{swapMeta:{...tx.swapMeta!,tankFunding:{...meta,refund}}});
        }
      }
    }
    else if (bridge && code !== undefined && TERMINAL_STATUS_CODES.has(code) &&
      code !== BungeeStatusCode.SETTLED && code !== BungeeStatusCode.FULFILLED) status = "failed";
    else if (!hash || !/^0x[0-9a-f]{64}$/i.test(hash)) status = "pending";
    else if (meta.delivered && meta.receiptHash === hash) amount = meta.delivered;
    else {
      status = "pending";
      await assertTank(tank);
      const raw = await fetchRawTransactionReceipt(hash, BASE).catch(() => null);
      const receipt = raw?.receipt;
      const matched = receipt?.transactionHash?.toLowerCase() === hash.toLowerCase();
      if (matched && receipt?.status === "0x0") status = "failed";
      else if (matched && receipt?.status === "0x1" &&
          Array.isArray(receipt.logs)) {
        const credit = tankCredit(receipt.logs, tank.address, meta.kind === "direct" ? tx.tx.from : undefined);
        if (credit >= BigInt(meta.minimum)) {
          amount = credit.toString();
          status = "success";
          await updateTxInHistory(tx.id, { swapMeta: { ...tx.swapMeta!,
            tankFunding: { ...meta, delivered: amount, receiptHash: hash } } });
        } else status = "failed";
      }
    }
  }
  return { id: tx.id, createdAt: tx.createdAt, status, kind: meta.kind, amount: formatUnits(BigInt(amount), 6),
    broadcastUncertain: tx.broadcastUncertain === true && tx.status === "pending",
    recipient: tx.tx.from, txHash: reported ? undefined : hash, refunded:!!refund, refund,
    refundReported: reported && !refund, refundHash:reported ? bridge?.refundTxHash : undefined,
    source: meta.source, sourceToken: meta.input?.token, sourceLogo: tx.swapMeta?.sellTokenLogo,
    sourceHash: tx.txHash, sourceChainId: tx.chainId };
}

export async function tankHistory(tank: Tank) {
  const rows = [];
  const address = tank.address.toLowerCase();
  // Apply the limit after filtering. A busy payer can have thousands of newer
  // transactions unrelated to this tank, including funding for other seeds.
  const { items } = await getTxHistoryPage({ limit: 20, matches: tx =>
    (tx.gasTank?.tank?.toLowerCase() === address && !!tx.gasTank.wei) ||
    tx.swapMeta?.tankFunding?.recipient?.toLowerCase() === address ||
    (tx.id.startsWith(PREFIX) && tx.tx.from.toLowerCase() === address && !!tx.transferMeta),
  });
  await assertTank(tank);
  for (const tx of items) {
    if (tx.gasTank?.tank?.toLowerCase() === address && tx.gasTank.wei) {
      const meta = tx.gasTank;
      rows.push({ id:tx.id, createdAt:tx.createdAt, recipient:tx.tx.from, kind:"refill",
        status:meta.destinationTxHash ? "success" : meta.stage === "failed" ? "failed" : "pending",
        refundHash:meta.refundHash, refunded:!!meta.refundHash,
        refund:meta.refundDestinationUsdc && meta.refundHash
          ? {hash:meta.refundHash,amount:meta.refundDestinationUsdc,symbol:"USDC"}
          : meta.refundNative && meta.refundHash ? {hash:meta.refundHash,amount:meta.refundNative,
          symbol:MAINNET_CHAIN_REGISTRY.find(c=>c.chainId===tx.chainId)?.nativeCurrency.symbol ?? ""} : undefined, refundUsdc:meta.refundUsdc, amount:meta.refillUsd, baseGas:meta.baseGasUsd, relayFee:meta.relayFeeUsd, chainId:tx.chainId, nativeAmount:formatUnits(BigInt(tx.gasTank.wei),18),
        sourceHash:meta.sourceTxHash, sourceChainId:BASE, txHash:meta.destinationTxHash });
    } else if (tx.swapMeta?.tankFunding?.recipient?.toLowerCase() === address)
      rows.push(fundingRow(tx, tank));
    else if (tx.id.startsWith(PREFIX) && tx.tx.from.toLowerCase() === address && tx.transferMeta)
      rows.push({ id: tx.id, createdAt: tx.createdAt, status: tx.status, amount: tx.transferMeta.amount,
        recipient: tx.transferMeta.recipient, txHash: tx.txHash, fee: tx.erc20FeePayment?.amountWei });
  }
  const result = await Promise.all(rows);
  await assertTank(tank);
  return { success: true, rows: result };
}
