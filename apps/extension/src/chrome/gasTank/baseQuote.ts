import { encodeFunctionData, getAddress, isAddress, parseAbi, zeroAddress, type Hex } from "viem";
import type { Address } from "../feePayment/pimlicoTypes";
import { validRefillAmount } from "@walletchan/shared/gasTank";
import { createTokenApprovalCall } from "../feePayment/paymaster";
import { BASE, USDC } from "./policy";
import { equal, sameAddress, isHash, refillUnits, proxy, router, type RefillIntent } from "./relayPolicy";
import { permit2Types } from "./relayTypes";

export const permit2 = "0x000000000022D473030F116dDEE9F6B43aC78BA3";
const token = USDC.toLowerCase() as Address;
const abi = parseAbi([
  "function cleanupNative(uint256 amount,address recipient,bytes metadata)",
  "function permit2TransferAndMulticall(address user,((address token,uint256 amount)[] permitted,uint256 nonce,uint256 deadline) permit,(address target,bool allowFailure,uint256 value,bytes callData)[] calls,address refundTo,address nftRecipient,bytes metadata,bytes permitSignature)",
]);
export const baseGasCap = 50000n;
function check(ok: unknown): asserts ok {
  if (!ok) throw Error("Unverified Base refill");
}

// The router must pay at least the requested amount atomically. Its final
// cleanup sends any excess to the same recipient.
export function verifyBaseQuote(raw: unknown, intent: RefillIntent, now = Date.now()) {
  const q = raw as Record<string, any>;
  const tank = getAddress(intent.tank).toLowerCase() as Address;
  const recipient = getAddress(intent.recipient).toLowerCase() as Address;
  const { wei, usd } = intent;
  const { currencyIn: sell, currencyOut: buy } = q.details;
  check(intent.chainId === BASE && validRefillAmount(BASE,wei) &&
    tank !== recipient && tank !== zeroAddress && recipient !== zeroAddress && isHash(q.requestId) &&
    sameAddress(q.details.sender, tank) && sameAddress(q.details.recipient, recipient) &&
    sell.currency.chainId === BASE && sameAddress(sell.currency.address, token) && sell.currency.decimals === 6 &&
    typeof sell.amount === "string" && /^[1-9]\d{0,77}$/.test(sell.amount) && BigInt(sell.amount) < (1n << 256n) &&
    buy.currency.chainId === BASE && buy.currency.address === zeroAddress && buy.currency.decimals === 18 &&
    buy.amount === wei && buy.minimumAmount === wei);
  const amount = BigInt(sell.amount);
  const fee = amount - refillUnits(usd);
  if (fee + baseGasCap > 100000n) throw Error("Refill fee too high");
  // Ignore the provider's approval bytes. Build an exact allowance locally.
  check(Array.isArray(q.steps) && q.steps.length === 2 && q.steps[0].id === "approve" &&
    q.steps[1].id === "authorize" && q.steps[1].kind === "signature");
  const sign = q.steps[1].data.sign;
  const { nonce, deadline, witness } = sign.value;
  const metadata = witness.metadata as Hex;
  check(typeof nonce === "string" && /^\d{1,76}$/.test(nonce) && Number.isSafeInteger(deadline) &&
    deadline * 1000 > now + 5000 && deadline * 1000 <= now + 660000 &&
    typeof metadata === "string" && /^0x[0-9a-f]{64}00$/.test(metadata));
  check(Array.isArray(witness.call3Values) && witness.call3Values.length === 3);
  // Relay selects the liquidity provider. Bind its call to the exact approval and payout.
  const {target, callData} = witness.call3Values[1];
  check(typeof target === "string" && isAddress(target) &&
    ![tank, recipient, token, router, proxy, permit2.toLowerCase(), zeroAddress].includes(target.toLowerCase()) &&
    typeof callData === "string" && /^0x(?:[0-9a-fA-F]{2}){4,}$/.test(callData));
  const swap = {target:target as Address, callData:callData as Hex, allowFailure:false, value:"0"} as const;
  const cleanup = (value: bigint) => encodeFunctionData({abi,functionName:"cleanupNative",args:[value,recipient,metadata]});
  const calls = [
    {target:token, allowFailure:false, value:"0", callData:createTokenApprovalCall(token,swap.target,amount).data!},
    swap,
    {target:router, allowFailure:false, value:0, callData:cleanup(0n)},
  ] as const;
  const message = {permitted:[{token,amount:sell.amount}],spender:proxy,nonce,deadline,
    witness:{relayer:tank,msgValue:"0",refundTo:recipient,nftRecipient:recipient,metadata,call3Values:calls}};
  const typed = {domain:{name:"Permit2",chainId:BASE,verifyingContract:permit2},
    primaryType:"PermitBatchWitnessTransferFrom",types:permit2Types} as const;
  check(equal(sign,{...typed,signatureKind:"eip712",value:message}));
  const call3Values = calls.map((call,i)=>({...call,value:0n,callData:i===2 ? cleanup(BigInt(wei)) : call.callData}));
  const permit = {...typed,message:{...message,witness:{...message.witness,call3Values}}};
  return {permit, amount, fee, validBefore:deadline as number, requestId:q.requestId as Hex,
    calls(signature: Hex) {
      const permitData = { permitted:[{token,amount}],nonce:BigInt(nonce),deadline:BigInt(deadline) };
      return [createTokenApprovalCall(token,permit2,amount),{to:proxy as Address,data:encodeFunctionData({abi,
        functionName:"permit2TransferAndMulticall",args:[tank,permitData,call3Values,recipient,recipient,metadata,signature]})}];
    }};
}
