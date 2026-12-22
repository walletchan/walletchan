import { serializeTransaction, toHex } from "viem";
import { contracts } from "../../src/chrome/rescue/contracts";

// Fixed inert signature fields for in-memory transport tests. No private key,
// real transaction data or network calls. The selector does not execute.
export function relayFixture(chainId: number, authorizationChain = chainId) {
  const fields = { r: toHex(1n, { size: 32 }), s: toHex(1n, { size: 32 }), yParity: 0 } as const;
  return serializeTransaction(
    {
      chainId,
      type: "eip7702",
      to: contracts.DelegationManager,
      gas: 500000n,
      nonce: 1,
      maxPriorityFeePerGas: 100000000n,
      maxFeePerGas: 100000000n,
      data: "0xdeadbeef",
      value: 0n,
      authorizationList: [
        { chainId: authorizationChain, address: contracts.EIP7702StatelessDeleGatorImpl, nonce: 0, ...fields },
      ],
    },
    fields,
  );
}
