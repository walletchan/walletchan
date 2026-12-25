import type {
  Address,
  Eip7702Authorization,
  Hex,
  PackedUserOperationV07,
  PimlicoGasPriceTiers,
  PimlicoPaymasterData,
  PimlicoTokenQuote,
  UserOperationGasEstimate,
} from "./pimlicoTypes";
import {
  addBoundedTokenApproval,
  createDummyTokenApprovalCall,
  createTokenApprovalCall,
  createTokenApprovalResetCall,
  getMaxTokenCost,
} from "./paymaster";
import {
  encodeMetaMaskDeleGatorCalls,
  METAMASK_EOA_STUB_SIGNATURE,
  type FeePaymentCall,
} from "./userOperation";

export interface PimlicoPreparationClient {
  getTokenQuotes(tokens: Address[]): Promise<PimlicoTokenQuote[]>;
  getUserOperationGasPrice(): Promise<PimlicoGasPriceTiers>;
  getPaymasterStubData(
    userOperation: PackedUserOperationV07,
    token: Address,
    expectedPaymaster: Address,
  ): Promise<PimlicoPaymasterData>;
  estimateUserOperationGas(
    userOperation: PackedUserOperationV07,
  ): Promise<UserOperationGasEstimate>;
  getPaymasterData(
    userOperation: PackedUserOperationV07,
    token: Address,
    expectedPaymaster: Address,
  ): Promise<PimlicoPaymasterData>;
}

export interface PreparedTokenUserOperation {
  userOperation: PackedUserOperationV07;
  calls: FeePaymentCall[];
  quote: PimlicoTokenQuote;
  maximumTokenCost: bigint;
  approvalAmount: bigint | null;
  approvalAdded: boolean;
}

/** Original USDC ceiling retained for compatibility with the v1 test suite. */
export const MAX_USDC_GAS_COST = 100_000_000n;

function applyPaymasterData(
  userOperation: PackedUserOperationV07,
  data: PimlicoPaymasterData,
): PackedUserOperationV07 {
  return {
    ...userOperation,
    paymaster: data.paymaster,
    paymasterData: data.paymasterData,
    paymasterVerificationGasLimit:
      data.paymasterVerificationGasLimit ??
      userOperation.paymasterVerificationGasLimit ??
      "0x0",
    paymasterPostOpGasLimit:
      data.paymasterPostOpGasLimit ??
      userOperation.paymasterPostOpGasLimit ??
      "0x0",
  };
}

function maximumGas(left: Hex | undefined, right: Hex | undefined): Hex | undefined {
  if (left === undefined) return right;
  if (right === undefined) return left;
  return BigInt(left) >= BigInt(right) ? left : right;
}

function applyGasEstimate(
  userOperation: PackedUserOperationV07,
  estimate: UserOperationGasEstimate,
): PackedUserOperationV07 {
  return {
    ...userOperation,
    callGasLimit: estimate.callGasLimit,
    verificationGasLimit: estimate.verificationGasLimit,
    preVerificationGas: estimate.preVerificationGas,
    paymasterVerificationGasLimit:
      maximumGas(userOperation.paymasterVerificationGasLimit, estimate.paymasterVerificationGasLimit),
    // ERC-7677: the paymaster supplies its postOp budget. Bundler recommendations
    // must not replace that budget before the final paymaster request.
    paymasterPostOpGasLimit:
      userOperation.paymasterPostOpGasLimit ?? estimate.paymasterPostOpGasLimit,
  };
}

const ESTIMATED_GAS_FIELDS = ["callGasLimit", "verificationGasLimit", "preVerificationGas", "paymasterVerificationGasLimit"] as const;
type GasFloors = Partial<Record<typeof ESTIMATED_GAS_FIELDS[number], Hex>>;
async function finalizeEnvelope(
  client: PimlicoPreparationClient,
  userOperation: PackedUserOperationV07,
  token: Address,
  paymaster: Address,
  floors: GasFloors,
): Promise<PackedUserOperationV07> {
  const stubData = await client.getPaymasterStubData(userOperation, token, paymaster);
  const withStub = applyPaymasterData(userOperation, stubData);
  const withEstimate = applyGasEstimate(withStub, await client.estimateUserOperationGas(withStub));
  for (const key of ESTIMATED_GAS_FIELDS) {
    if (floors[key] && BigInt(floors[key]!) > BigInt(withEstimate[key] ?? "0x0")) withEstimate[key] = floors[key]!;
  }
  const data = await client.getPaymasterData(withEstimate, token, paymaster);
  // Read-only validation is allowed, but changing any finalized field requires
  // fresh paymaster data. No owner signature exists during this preparation.
  return applyPaymasterData(withEstimate, data);
}

/** Public pricing only. The operation itself still requires a finalized paymaster estimate. */
export async function getTokenGasPricing(client: PimlicoPreparationClient, token: Address) {
  const [quotes, gasPrices] = await Promise.all([
    client.getTokenQuotes([token]),
    client.getUserOperationGasPrice(),
  ]);
  const quote = quotes[0];
  if (!quote || quotes.length !== 1) {
    throw new Error("Pimlico did not return exactly one fee-token quote");
  }
  return {quote, gasPrices};
}

type PreparationParams = {
  sender: Address;
  nonce: Hex;
  calls: readonly FeePaymentCall[];
  token: Address;
  maximumGasCost: bigint;
  pricing?: Awaited<ReturnType<typeof getTokenGasPricing>>;
  currentAllowance?: bigint;
  getCurrentAllowance?: (paymaster: Address) => Promise<bigint>;
  eip7702Auth?: Eip7702Authorization;
  encodeCalls?: (calls: readonly FeePaymentCall[]) => Hex;
  stubSignature?: Hex;
  validateFinalGas?: (operation: PackedUserOperationV07) => Promise<UserOperationGasEstimate>;
};

export async function prepareTokenUserOperation(
  client: PimlicoPreparationClient,
  params: PreparationParams,
): Promise<PreparedTokenUserOperation> {
  const estimate = await estimateTokenUserOperation(client, params);
  return estimate.finalize(params.calls);
}

// Max withdrawals can size the transfer after the dummy approval simulation.
// Only the exact calls passed to finalize receive final paymaster data.
export async function estimateTokenUserOperation(
  client: PimlicoPreparationClient, params: PreparationParams, feeHint?: bigint,
) {
  const encodeCalls = params.encodeCalls ?? ((calls: readonly FeePaymentCall[]) => encodeMetaMaskDeleGatorCalls(params.sender, calls));
  if (params.calls.length === 0) throw new Error("At least one call is required");
  const {quote, gasPrices} = params.pricing ?? await getTokenGasPricing(client, params.token);
  if (quote.token.toLowerCase() !== params.token.toLowerCase()) throw Error("Fee token changed");
  const currentAllowance =
    params.currentAllowance ??
    (await params.getCurrentAllowance?.(quote.paymaster));
  if (currentAllowance === undefined || currentAllowance < 0n) {
    throw new Error("Current fee-token allowance is unavailable");
  }

  // A recent fee can predict the approval for simulation only. Rebuild the
  // actual calls from the fresh estimate before requesting paymaster data.
  const hint = feeHint && feeHint > 0n && feeHint <= params.maximumGasCost ? feeHint : undefined;
  const userOperation: PackedUserOperationV07 = {
    sender: params.sender,
    nonce: params.nonce,
    callData: encodeCalls(hint && hint <= currentAllowance ? params.calls : [
      ...(currentAllowance > 0n ? [createTokenApprovalResetCall(params.token, quote.paymaster)] : []),
      hint ? createTokenApprovalCall(params.token, quote.paymaster, hint)
        : createDummyTokenApprovalCall(params.token, quote.paymaster),
      ...params.calls,
    ]),
    callGasLimit: "0x0",
    verificationGasLimit: "0x0",
    preVerificationGas: "0x0",
    maxFeePerGas: gasPrices.standard.maxFeePerGas,
    maxPriorityFeePerGas: gasPrices.standard.maxPriorityFeePerGas,
    signature: params.stubSignature ?? METAMASK_EOA_STUB_SIGNATURE,
    ...(params.eip7702Auth ? { eip7702Auth: params.eip7702Auth } : {}),
  };

  const stubData = await client.getPaymasterStubData(
    userOperation,
    params.token,
    quote.paymaster,
  );
  const stub = applyPaymasterData(userOperation, stubData);
  const estimated = applyGasEstimate(stub, await client.estimateUserOperationGas(stub));

  return {
    maximumTokenCost: getMaxTokenCost(estimated, quote),
    finalize: (calls: readonly FeePaymentCall[]) => finalizeTokenUserOperation(
      client, { ...params, calls }, estimated, quote, currentAllowance, encodeCalls, !!hint,
    ),
  };
}

async function finalizeTokenUserOperation(
  client: PimlicoPreparationClient, params: PreparationParams, userOperation: PackedUserOperationV07,
  quote: PimlicoTokenQuote, currentAllowance: bigint, encodeCalls: (calls: readonly FeePaymentCall[]) => Hex,
  usedHint: boolean,
): Promise<PreparedTokenUserOperation> {
  if (!params.calls.length) throw new Error("At least one call is required");
  const initial = addBoundedTokenApproval(params.calls, {
    token: params.token,
    quote,
    estimatedUserOperation: userOperation,
    currentAllowance,
  });
  let calls = initial.calls;
  let approvalAmount = initial.approvalAdded ? initial.maximumTokenCost : null;
  const callData = encodeCalls(calls);
  const exactEstimate = usedHint && userOperation.callData === callData;
  userOperation = { ...userOperation, callData };
  const floors: GasFloors = {};
  let gasChecks = 0;
  // Gas changes can increase the bounded approval; rebuild it BEFORE validating
  // postOp collection. Otherwise the validation itself can fail on old allowance.
  for (let attempt = 0; attempt < (params.validateFinalGas ? 5 : 2); attempt++) {
    userOperation = attempt === 0 && exactEstimate
      ? applyPaymasterData(userOperation, await client.getPaymasterData(userOperation, params.token, quote.paymaster))
      : await finalizeEnvelope(client, userOperation, params.token, quote.paymaster, floors);
    const maximumTokenCost = getMaxTokenCost(userOperation, quote);
    if (params.maximumGasCost <= 0n || maximumTokenCost <= 0n || maximumTokenCost > params.maximumGasCost) {
      throw new Error("Fee-token gas quote exceeds WalletChan's safety limit");
    }
    if ((approvalAmount ?? currentAllowance) < maximumTokenCost) {
      calls = addBoundedTokenApproval(params.calls, { token: params.token, quote, estimatedUserOperation: userOperation, currentAllowance }).calls;
      approvalAmount = maximumTokenCost;
      userOperation = { ...userOperation, callData: encodeCalls(calls) };
      continue;
    }
    if (params.validateFinalGas) {
      const required = await params.validateFinalGas(userOperation);
      const deficits = ESTIMATED_GAS_FIELDS.filter(key => BigInt(required[key] ?? "0x0") > BigInt(userOperation[key] ?? "0x0"));
      if (deficits.length) {
        if (++gasChecks >= 3) break;
        for (const key of deficits) floors[key] = `0x${(BigInt(required[key]!) * 125n / 100n + 10000n).toString(16)}`;
        continue;
      }
    }
    return { userOperation, calls, quote, maximumTokenCost, approvalAmount, approvalAdded: approvalAmount !== null };
  }
  throw new Error(params.validateFinalGas
    ? "Fee-payment gas estimates did not stabilize before signing. Retry the review."
    : "Pimlico maximum token cost did not stabilize");
}

export type PreparedUsdcUserOperation = PreparedTokenUserOperation;
export async function prepareUsdcUserOperation(
  client: PimlicoPreparationClient,
  params: Omit<Parameters<typeof prepareTokenUserOperation>[1], "token" | "maximumGasCost"> & {
    usdc: Address;
  },
): Promise<PreparedTokenUserOperation> {
  return prepareTokenUserOperation(client, {
    ...params,
    token: params.usdc,
    maximumGasCost: MAX_USDC_GAS_COST,
  });
}
