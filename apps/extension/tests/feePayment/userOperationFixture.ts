import type { PackedUserOperationV07 } from "../../src/chrome/feePayment/pimlicoTypes";

export const operationFixture: PackedUserOperationV07 = {
  sender: "0x1111111111111111111111111111111111111111",
  nonce: "0x7",
  callData: "0x1234",
  callGasLimit: "0x100",
  verificationGasLimit: "0x200",
  preVerificationGas: "0x300",
  maxFeePerGas: "0x400",
  maxPriorityFeePerGas: "0x500",
  paymaster: "0x4444444444444444444444444444444444444444",
  paymasterVerificationGasLimit: "0x600",
  paymasterPostOpGasLimit: "0x700",
  paymasterData: "0xabcd",
  signature: `0x${"11".repeat(65)}`,
};
