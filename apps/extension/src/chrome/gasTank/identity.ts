import type { Address } from "../feePayment/pimlicoTypes";
import { signFeePaymentEip7702Authorization } from "../feePayment/authorization";
import { signMetaMaskUserOperation } from "../feePayment/userOperation";
import { BASE, verifyWithdrawal, verifyTankBatch } from "./policy";
import { baseGasCap, verifyBaseQuote } from "./baseQuote";
import type { BaseReview } from "./baseRefill";
import type { Review } from "./review";

import { bytesToHex } from "viem";
import { privateKeyToAddress, privateKeyToAccount } from "viem/accounts";
import { visitHardenedNode } from "../mnemonic/hardenedNode";

// ASCII GAST, version 1, hardened tank index. The path is part of the recovery contract.
const components = (index: number) => [44, 60, 0x47415354, 1, index] as const;

export function deriveGasTankAddress(phrase: string, index = 0): Address {
  return visitHardenedNode(phrase, components(index), node =>
    privateKeyToAddress(bytesToHex(node.privateKey!)) as Address);
}

export function signWithdrawal(phrase: string, review: Review | BaseReview, check: () => void) {
  const { tank, amount, balance, allowance, prepared, needsAuthorization, eoaNonce } = review;
  if ("basePermit" in review) {
    const quote = verifyBaseQuote(review.raw, review.intent);
    if (review.intent.tank !== tank.address || quote.amount !== amount) throw Error("Tank changed");
    verifyTankBatch(tank.address, amount, balance, allowance, prepared, quote.calls(review.basePermit), baseGasCap);
  } else verifyWithdrawal(tank.address, review.recipient, amount, balance, allowance, prepared);
  return visitHardenedNode(phrase, components(tank.index), async node => {
    const key = bytesToHex(node.privateKey!);
    if (privateKeyToAddress(key) !== tank.address) throw new Error("Gas Tank changed");
    check();
    const eip7702Auth = needsAuthorization
      ? await signFeePaymentEip7702Authorization(key, {
          chainId: BASE, currentEoaNonce: eoaNonce!, rpcUrl: review.rpcUrl,
        }) : undefined;
    check();
    const operation = { ...prepared.userOperation, eip7702Auth };
    const signature = await signMetaMaskUserOperation(key, operation, BASE);
    check();
    return { ...operation, signature };
  });
}

// Bind both signatures to the same reconstructed order before releasing either.
export async function signTankRefill(phrase: string, intent: import("./relayPolicy").RefillIntent,
  raw: unknown, tank: { index: number }, check: () => void) {
  const { verifyRelayQuote } = await import("./relayPolicy");
  const quote = intent.chainId === BASE ? verifyBaseQuote(raw,intent) : verifyRelayQuote(raw, intent);
  return visitHardenedNode(phrase, components(tank.index), async node => {
    const signer = privateKeyToAccount(bytesToHex(node.privateKey!));
    if (signer.address !== intent.tank) throw Error("Tank changed");
    check();
    if ("calls" in quote) {
      const basePermit = await signer.signTypedData(quote.permit);
      check();
      return {basePermit};
    }
    const authorization = await signer.signTypedData(quote.multicall);
    check();
    const funding = await signer.signTypedData(quote.permit);
    check();
    return { authorization, funding };
  });
}
