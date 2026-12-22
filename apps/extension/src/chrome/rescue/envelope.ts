import {
  encodeFunctionData,
  encodePacked,
  erc20Abi,
  erc721Abi,
  erc1155Abi,
  parseAbi,
  toHex,
  zeroHash,
  type Address,
  type Hex,
} from "viem";
import type { PrivateKeyAccount } from "viem/accounts";
import { encodeBatchCalls } from "../batch/batchTxEncoding";
import {
  buildErc7710DelegationTypedData,
  buildSignedErc7710Delegation,
  encodeErc7710DelegationContext,
  randomSaltHex,
} from "../erc7715/delegationSigning";
import { contracts } from "./contracts";

export type Asset = { kind: "native" | "erc20" | "erc721" | "erc1155"; token: Address; id: string };
export type Holding = Asset & { amount: string };
export type Call = { to: Address; value: bigint; data: Hex };
const singleMode = zeroHash;
export const redemptionAbi = parseAbi(["function redeemDelegations(bytes[],bytes32[],bytes[])"]);

export function transfer(source: Address, recipient: Address, asset: Holding): Call {
  const amount = BigInt(asset.amount);
  if (asset.kind === "native") return { to: recipient, value: amount, data: "0x" };
  const data =
    asset.kind === "erc20"
      ? encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [recipient, amount] })
      : asset.kind === "erc721"
        ? encodeFunctionData({
            abi: erc721Abi,
            functionName: "safeTransferFrom",
            args: [source, recipient, BigInt(asset.id)],
          })
        : encodeFunctionData({
            abi: erc1155Abi,
            functionName: "safeTransferFrom",
            args: [source, recipient, BigInt(asset.id), amount, "0x"],
          });
  return { to: asset.token, value: 0n, data };
}

const rule = (enforcer: Hex, terms: Hex) => ({ enforcer, terms, args: "0x" as const });

// Revert even on ERC-20 false returns or a skipped 7702 authorization with no effect.
// ERC-721 enforcer keys by collection, so require one combined increase per collection.
function receipts(assets: Holding[], target: Address) {
  const collections = new Map<Address, bigint>();
  const rules = [];
  for (const a of assets) {
    const amount = BigInt(a.amount);
    if (a.kind === "erc721") collections.set(a.token, (collections.get(a.token) ?? 0n) + 1n);
    else if (a.kind === "native")
      rules.push(
        rule(
          contracts.NativeBalanceChangeEnforcer,
          encodePacked(["bool", "address", "uint256"], [false, target, amount]),
        ),
      );
    else if (a.kind === "erc20")
      rules.push(
        rule(
          contracts.ERC20BalanceChangeEnforcer,
          encodePacked(["bool", "address", "address", "uint256"], [false, a.token, target, amount]),
        ),
      );
    else
      rules.push(
        rule(
          contracts.ERC1155BalanceChangeEnforcer,
          encodePacked(
            ["bool", "address", "address", "uint256", "uint256"],
            [false, a.token, target, BigInt(a.id), amount],
          ),
        ),
      );
  }
  for (const [token, count] of collections)
    rules.push(
      rule(
        contracts.ERC721BalanceChangeEnforcer,
        encodePacked(["bool", "address", "address", "uint256"], [false, token, target, count]),
      ),
    );
  return rules;
}

export async function signRescue(
  source: PrivateKeyAccount,
  payer: PrivateKeyAccount,
  plan: {
    chainId?: number;
    // Only coordinator-validated calls. Never read calls from a GUI review.
    calls?: Call[];
    recipient: Address;
    assets: Holding[];
    expires: number;
    sourceNonce: number;
    payerNonce: number;
    gas: bigint;
    maxFeePerGas: bigint;
    maxPriorityFeePerGas: bigint;
  },
) {
  const chainId = plan.chainId ?? 1;
  const calls = plan.calls ?? plan.assets.map((asset) => transfer(source.address, plan.recipient, asset));
  // Only the worker constructs this self-call. All native value belongs to
  // the inner calls. Bind the entire execute(batch) payload to one redemption.
  const batch = encodeBatchCalls(
    calls.map(({ to, value, data }) => ({ to: to as Hex, value: toHex(value), data })),
    source.address,
  );
  const execution = encodePacked(["address", "uint256", "bytes"], [source.address, 0n, batch.data as Hex]);
  const caveats = [
    rule(contracts.ExactExecutionEnforcer, execution),
    rule(contracts.LimitedCallsEnforcer, toHex(1, { size: 32 })),
    rule(contracts.TimestampEnforcer, toHex(plan.expires, { size: 32 })),
    ...receipts(plan.assets, plan.recipient),
  ];
  const salt = randomSaltHex();
  const typedData = buildErc7710DelegationTypedData({
    chainId,
    delegator: source.address as Hex,
    delegate: payer.address as Hex,
    caveats,
    salt,
  });
  const signature = await source.signTypedData(typedData);
  const grant = buildSignedErc7710Delegation({ typedData, caveats, salt, signature });
  const data = encodeFunctionData({
    abi: redemptionAbi,
    functionName: "redeemDelegations",
    args: [[encodeErc7710DelegationContext([grant])], [singleMode], [execution]],
  });
  const authorization = await source.signAuthorization({
    chainId,
    contractAddress: contracts.EIP7702StatelessDeleGatorImpl,
    nonce: plan.sourceNonce,
  });
  return payer.signTransaction({
    chainId,
    type: "eip7702",
    authorizationList: [authorization],
    nonce: plan.payerNonce,
    to: contracts.DelegationManager,
    data,
    value: 0n,
    gas: plan.gas,
    maxFeePerGas: plan.maxFeePerGas,
    maxPriorityFeePerGas: plan.maxPriorityFeePerGas,
  });
}
