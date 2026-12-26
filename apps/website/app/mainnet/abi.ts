export const l2StandardBridgeAbi = [
  {
    inputs: [
      { name: "_localToken", type: "address" },
      { name: "_remoteToken", type: "address" },
      { name: "_amount", type: "uint256" },
      { name: "_minGasLimit", type: "uint32" },
      { name: "_extraData", type: "bytes" },
    ],
    name: "bridgeERC20",
    outputs: [],
    stateMutability: "nonpayable",
    type: "function",
  },
] as const;
