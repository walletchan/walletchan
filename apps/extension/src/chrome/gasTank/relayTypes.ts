// Relay settlement v1 EVM order and Base approval proxy v3.1 EIP-712 schemas.
// Never use provider-supplied type definitions for signing.
function fields(spec: string) {
  return spec.split(" ").map(pair => {
    const [name, type] = pair.split(":");
    return { name, type };
  });
}

export const orderTypes = {
  Order: fields("version:string solverChainId:string solver:address salt:uint256 inputs:Input[] output:Output fees:Fee[]"),
  Input: fields("payment:InputPayment refunds:InputRefund[]"),
  InputPayment: fields("chainId:string currency:bytes amount:uint256 weight:uint256"),
  InputRefund: fields("chainId:string recipient:bytes currency:bytes minimumAmount:uint256 deadline:uint32 extraData:bytes"),
  Output: fields("chainId:string payments:OutputPayment[] deadline:uint32 calls:bytes[] extraData:bytes"),
  OutputPayment: fields("recipient:bytes currency:bytes minimumAmount:uint256 expectedAmount:uint256"),
  Fee: fields("recipientChainId:string recipient:bytes currencyChainId:string currency:bytes amount:uint256"),
};
export const proxyTypes = {
  MulticallAuthorization: fields("from:address relayer:address msgValue:uint256 refundTo:address nftRecipient:address metadata:bytes fundingIndex:uint256 calls:Call3Value[] funding:FundingAuthorization[]"),
  Call3Value: fields("target:address allowFailure:bool value:uint256 callData:bytes"),
  FundingAuthorization: fields("token:address from:address value:uint256 validAfter:uint256 validBefore:uint256"),
};
export const usdcTypes = {
  ReceiveWithAuthorization: fields("from:address to:address value:uint256 validAfter:uint256 validBefore:uint256 nonce:bytes32"),
};

export const permit2Types = {
  PermitBatchWitnessTransferFrom: fields("permitted:TokenPermissions[] spender:address nonce:uint256 deadline:uint256 witness:RelayerWitness"),
  TokenPermissions: fields("token:address amount:uint256"),
  RelayerWitness: fields("relayer:address msgValue:uint256 refundTo:address nftRecipient:address metadata:bytes call3Values:Call3Value[]"),
  Call3Value: proxyTypes.Call3Value,
};
