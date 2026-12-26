import { approvalRevocationMask } from "@/lib/erc7715ApprovalRevocation";
import { normalizeErc7715Address } from "./address";
import { type Erc7715MappedCaveat } from "./caveatDefinitions";
import {
  approvalRevocationTerms,
  asObject,
  caveat,
  delegationNonceCaveat,
  erc20PeriodTransferTerms,
  erc20StreamingTerms,
  exactEmptyCalldataCaveat,
  expiryFromRules,
  hexQuantityToBigInt,
  MAX_UINT256,
  maybeTimestampCaveat,
  nativePeriodTransferTerms,
  nativeStreamingTerms,
  numberValue,
  optionalHexQuantityToBigInt,
  zeroNativeValueCaveat,
} from "./caveatEncoding";
import { validateErc7715PermissionRequestPayload } from "./permissionValidation";

export function buildErc7715PermissionCaveats(
  request: Record<string, unknown>,
  requestIndex = 0,
  options: { delegationNonce: bigint },
): Erc7715MappedCaveat[] {
  const permissionType = validateErc7715PermissionRequestPayload(
    request,
    requestIndex,
  );
  const permission = asObject(request.permission);
  const data = asObject(permission.data);
  const expiry = expiryFromRules(request.rules);
  const nonceCaveat = delegationNonceCaveat(options.delegationNonce);
  const exactCalldataCaveat = exactEmptyCalldataCaveat();
  const valueLteCaveat = zeroNativeValueCaveat();

  function withConstraints(...primary: Erc7715MappedCaveat[]) {
    const timestamp = maybeTimestampCaveat(0, expiry);
    return timestamp ? [...primary, nonceCaveat, timestamp] : [...primary, nonceCaveat];
  }

  switch (permissionType) {
    case "native-token-allowance": {
      const amountCaveat = caveat(
        "NativeTokenPeriodTransferEnforcer",
        nativePeriodTransferTerms({
          periodAmount: hexQuantityToBigInt(
            data.allowanceAmount,
            "native-token-allowance.data.allowanceAmount",
          ),
          periodDuration: MAX_UINT256,
          startDate: numberValue(
            data.startTime,
            "native-token-allowance.data.startTime",
          ),
        }),
      );
      return withConstraints(amountCaveat, exactCalldataCaveat);
    }

    case "native-token-periodic": {
      const periodCaveat = caveat(
        "NativeTokenPeriodTransferEnforcer",
        nativePeriodTransferTerms({
          periodAmount: hexQuantityToBigInt(
            data.periodAmount,
            "native-token-periodic.data.periodAmount",
          ),
          periodDuration: numberValue(
            data.periodDuration,
            "native-token-periodic.data.periodDuration",
          ),
          startDate: numberValue(
            data.startTime,
            "native-token-periodic.data.startTime",
          ),
        }),
      );
      return withConstraints(periodCaveat, exactCalldataCaveat);
    }

    case "native-token-stream": {
      const streamCaveat = caveat(
        "NativeTokenStreamingEnforcer",
        nativeStreamingTerms({
          initialAmount: optionalHexQuantityToBigInt(
            data.initialAmount,
            0n,
            "native-token-stream.data.initialAmount",
          ),
          maxAmount: optionalHexQuantityToBigInt(
            data.maxAmount,
            MAX_UINT256,
            "native-token-stream.data.maxAmount",
          ),
          amountPerSecond: hexQuantityToBigInt(
            data.amountPerSecond,
            "native-token-stream.data.amountPerSecond",
          ),
          startTime: numberValue(
            data.startTime,
            "native-token-stream.data.startTime",
          ),
        }),
      );
      return withConstraints(streamCaveat, exactCalldataCaveat);
    }

    case "erc20-token-allowance": {
      const amountCaveat = caveat(
        "ERC20PeriodTransferEnforcer",
        erc20PeriodTransferTerms({
          tokenAddress: normalizeErc7715Address(
            data.tokenAddress,
            "erc20-token-allowance.data.tokenAddress",
          ),
          periodAmount: hexQuantityToBigInt(
            data.allowanceAmount,
            "erc20-token-allowance.data.allowanceAmount",
          ),
          periodDuration: MAX_UINT256,
          startDate: numberValue(
            data.startTime,
            "erc20-token-allowance.data.startTime",
          ),
        }),
      );
      return withConstraints(amountCaveat, valueLteCaveat);
    }

    case "erc20-token-periodic": {
      const periodCaveat = caveat(
        "ERC20PeriodTransferEnforcer",
        erc20PeriodTransferTerms({
          tokenAddress: normalizeErc7715Address(
            data.tokenAddress,
            "erc20-token-periodic.data.tokenAddress",
          ),
          periodAmount: hexQuantityToBigInt(
            data.periodAmount,
            "erc20-token-periodic.data.periodAmount",
          ),
          periodDuration: numberValue(
            data.periodDuration,
            "erc20-token-periodic.data.periodDuration",
          ),
          startDate: numberValue(
            data.startTime,
            "erc20-token-periodic.data.startTime",
          ),
        }),
      );
      return withConstraints(periodCaveat, valueLteCaveat);
    }

    case "erc20-token-stream": {
      const streamCaveat = caveat(
        "ERC20StreamingEnforcer",
        erc20StreamingTerms({
          tokenAddress: normalizeErc7715Address(
            data.tokenAddress,
            "erc20-token-stream.data.tokenAddress",
          ),
          initialAmount: optionalHexQuantityToBigInt(
            data.initialAmount,
            0n,
            "erc20-token-stream.data.initialAmount",
          ),
          maxAmount: optionalHexQuantityToBigInt(
            data.maxAmount,
            MAX_UINT256,
            "erc20-token-stream.data.maxAmount",
          ),
          amountPerSecond: hexQuantityToBigInt(
            data.amountPerSecond,
            "erc20-token-stream.data.amountPerSecond",
          ),
          startTime: numberValue(
            data.startTime,
            "erc20-token-stream.data.startTime",
          ),
        }),
      );
      return withConstraints(streamCaveat, valueLteCaveat);
    }

    case "token-approval-revocation": {
      const approvalCaveat = caveat(
        "ApprovalRevocationEnforcer",
        approvalRevocationTerms(approvalRevocationMask(data)),
      );
      return withConstraints(approvalCaveat);
    }
  }
}
