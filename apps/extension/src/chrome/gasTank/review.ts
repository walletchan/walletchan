import { tankKey } from "./registry";
import { WALLETCHAN_PIMLICO_PROXY_BASE } from "@/constants/externalUrls";
import { createDummyFeePaymentAuthorization } from "../feePayment/authorization";
import { createFeePaymentPublicClient, readFeePaymentAccountState, getFeeTokenAllowance, getFeeTokenBalance } from "../feePayment/chainState";
import { getPendingUserOperations } from "../feePayment/pendingOperations";
import { PimlicoClient, PimlicoRpcError } from "../feePayment/pimlicoClient";
import { estimateTokenUserOperation, getTokenGasPricing } from "../feePayment/prepareUserOperation";
import { getPimlicoFeeToken } from "../feePayment/tokens";
import { getStoredResolvedChainById } from "@/lib/chains";
import { BASE, PAYMASTER, USDC, priceWithdrawal, verifyWithdrawal, withdrawalCall, withdrawalRecipient } from "./policy";
import { assertTank, resolveTank, type Tank } from "./snapshot";

export function withdrawalClient() {
  return new PimlicoClient(`${WALLETCHAN_PIMLICO_PROXY_BASE}/${BASE}`, BASE);
}

export async function withdrawalState(tank: Tank) {
  await assertTank(tank);
  const chain = await getStoredResolvedChainById(BASE);
  if (!chain?.rpcUrl || chain.isCustom) throw new Error("Base unavailable");
  const pending = await getPendingUserOperations();
  if (pending.some(p => p.chainId === BASE && p.sender.toLowerCase() === tank.address.toLowerCase()))
    throw new Error("A withdrawal is pending");
  const client = createFeePaymentPublicClient(chain.rpcUrl);
  const [network, state, balance, allowance] = await Promise.all([
    client.getChainId(),
    readFeePaymentAccountState(client, chain.rpcUrl, BASE, tank.address),
    getFeeTokenBalance(client, USDC, tank.address),
    getFeeTokenAllowance(client, USDC, tank.address, PAYMASTER),
  ]);
  if (network !== BASE) throw new Error("Base unavailable");
  await assertTank(tank);
  return { chain, client, ...state, balance, allowance };
}

// Share only public Base pricing and a numeric simulation hint during edits.
// The original price timestamp bounds the lifetime of every resulting review.
type PricingWindow = {
  started: number;
  pricing: ReturnType<typeof getTokenGasPricing>;
  hint?: { key: string; fee: bigint };
};
let recent: PricingWindow | undefined;

function withdrawalPricing(client: PimlicoClient) {
  const started = Date.now();
  if (recent && started >= recent.started && started - recent.started < 10_000) return recent;
  const window: PricingWindow = { started, pricing: getTokenGasPricing(client, USDC) };
  recent = window;
  window.pricing.catch(() => { if (recent === window) recent = undefined; });
  return window;
}

export type Review = Awaited<ReturnType<typeof prepareWithdrawal>>;

export async function prepareWithdrawal(accountId: string, to: unknown, requested: unknown, expectedTank?: unknown) {
  const tank = await resolveTank(accountId);
  if (expectedTank !== undefined && expectedTank !== tankKey(tank)) throw Error("Seed changed");
  const recipient = withdrawalRecipient(to, tank.address);
  const token = getPimlicoFeeToken(BASE, USDC);
  if (!token) throw new Error("Base USDC fee payment unavailable");
  const client = withdrawalClient();
  const prices = withdrawalPricing(client);
  const expiresAt = prices.started + 45_000;
  const [state, pricing] = await Promise.all([withdrawalState(tank), prices.pricing]);
  if (pricing.quote.paymaster.toLowerCase() !== PAYMASTER.toLowerCase()) {
    if (recent === prices) recent = undefined;
    throw Error("Unexpected withdrawal paymaster");
  }
  const { balance, allowance, needsAuthorization, eoaNonce } = state;
  const key = JSON.stringify([tank.epoch, tank.address, recipient, state.chain.rpcUrl,
    state.userOperationNonce, eoaNonce, needsAuthorization, String(balance), String(allowance)]);
  const lastFee = prices.hint?.key === key ? prices.hint.fee : undefined;
  // For a fixed transfer, try the existing allowance without an approval.
  const covered = allowance < token.maximumGasCost ? allowance : token.maximumGasCost;
  const hint = lastFee ?? (requested !== "max" && covered > 0n ? covered : undefined);
  const { amount, prepared } = await priceWithdrawal(balance, requested, async amount => {
    await assertTank(tank);
    const simulate = (value: bigint, feeHint?: bigint) => estimateTokenUserOperation(client, {
      pricing,
      sender: tank.address, nonce: state.userOperationNonce, token: USDC,
      calls: [withdrawalCall(recipient, value)], maximumGasCost: token.maximumGasCost,
      currentAllowance: allowance,
      eip7702Auth: needsAuthorization ? createDummyFeePaymentAuthorization({
        chainId: BASE, currentEoaNonce: eoaNonce!,
      }) : undefined,
    }, feeHint);
    const candidate = requested === "max" && lastFee && lastFee < balance ? balance - lastFee : amount;
    const estimate = await simulate(candidate, hint).catch(async error => {
      // Insufficient allowance may revert during simulation. Only retry
      // an explicit RPC rejection, never invalid provider data or transport errors.
      if (!hint || !(error instanceof PimlicoRpcError) ||
          ![-32500, -32501, -32521, -32000, 3].includes(error.code ?? 0)) throw error;
      await assertTank(tank);
      return simulate(amount);
    });
    return {
      maximumTokenCost: estimate.maximumTokenCost,
      finalize: async (exact: bigint) => {
        await assertTank(tank);
        return estimate.finalize([withdrawalCall(recipient, exact)]);
      },
    };
  });
  await assertTank(tank);
  verifyWithdrawal(tank.address, recipient, amount, balance, allowance, prepared);
  if (Date.now() >= expiresAt) throw new Error("Quote expired");
  prices.hint = { key, fee: prepared.maximumTokenCost };
  return { id: crypto.randomUUID(), tank, recipient, amount, balance, allowance, prepared,
    expiresAt, needsAuthorization, eoaNonce, rpcUrl: state.chain.rpcUrl };
}
