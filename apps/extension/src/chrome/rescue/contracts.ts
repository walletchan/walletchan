import { domainSeparator, keccak256, toHex, type Hex } from "viem";
import { EIP_7702_DEFAULT_DELEGATE } from "@/constants/chainRegistry";
import {
  ERC7710_DELEGATION_MANAGER,
  METAMASK_DELEGATOR_V1_3_CAVEAT_ENFORCERS,
} from "../erc7715/caveatDefinitions";

// Ethereum mainnet v1.3.0. Verify runtime code, including immutable addresses.
export const contracts = {
  DelegationManager: ERC7710_DELEGATION_MANAGER,
  EIP7702StatelessDeleGatorImpl: EIP_7702_DEFAULT_DELEGATE,
  ERC20BalanceChangeEnforcer: "0xcdF6aB796408598Cea671d79506d7D48E97a5437",
  ERC721BalanceChangeEnforcer: "0x8aFdf96eDBbe7e1eD3f5Cd89C7E084841e12A09e",
  ERC1155BalanceChangeEnforcer: "0x63c322732695cAFbbD488Fc6937A0A7B66fC001A",
  ExactExecutionEnforcer: "0x146713078D39eCC1F5338309c28405ccf85Abfbb",
  LimitedCallsEnforcer: "0x04658B29F6b82ed55274221a06Fc97D318E25416",
  NativeBalanceChangeEnforcer: "0xbD7B277507723490Cd50b12EaaFe87C616be6880",
  TimestampEnforcer: METAMASK_DELEGATOR_V1_3_CAVEAT_ENFORCERS.TimestampEnforcer,
} as const;

export const runtimeHashes = {
  DelegationManager: "0x762a7ccac3fba1fce7751870298c097c0d050451d9b4a1f0935e65dc4078d1d3",
  EIP7702StatelessDeleGatorImpl: "0x0b77e469f5603ed1e9ff0e7ee56238b61a8cf7cb3185b33e53e2eeaad50109ab",
  ERC20BalanceChangeEnforcer: "0x7661ade9afeeb057a8189e93979ce5d812bfb3cfba24c5d6be54f19bd02647a3",
  ERC721BalanceChangeEnforcer: "0xdd32a8bbbe847598d8ccc9aa610c6a0bc07f64335c9a9037a7996ddb9ba25565",
  ERC1155BalanceChangeEnforcer: "0x61d99976f54b6a7496245a934db4da313c1a3c9972b9ed131e30b3e5457c382c",
  ExactExecutionEnforcer: "0xd695eefffb5a4da6d7db7dbae12d3a85dff43d9b274b1217ad1498d73539dc5e",
  LimitedCallsEnforcer: "0x3a07a1b31d8f8f29cde4260f88fc5011e003e4bdbd519c8274fc7092d2356468",
  NativeBalanceChangeEnforcer: "0x61f455a893e4dcb39599bfcd8f59000e438c52639b278b933e469610c7761b76",
  TimestampEnforcer: "0x1da353833766081398664c131a50988f6f7190d6a1a974f497607b974705900c",
} as const;

// v1.3 caches block.chainid and its EIP-712 domain separator as PUSH32
// operands. Verify BOTH exact values before substituting Ethereum's operands
// for the full runtime hash. Every other byte (including opcodes) stays pinned.
const domainCache = {
  DelegationManager: { offset: 6767, name: "DelegationManager" },
  EIP7702StatelessDeleGatorImpl: { offset: 5801, name: "EIP7702StatelessDeleGator" },
};

export function matchesRescueRuntime(key: keyof typeof contracts, chainId: number, code: Hex) {
  if (chainId === 1 || (key !== "DelegationManager" && key !== "EIP7702StatelessDeleGatorImpl"))
    return keccak256(code) === runtimeHashes[key];

  const { offset, name } = domainCache[key];
  const start = 2 + offset * 2;
  const separator = start + 42 * 2;
  const cachedId = (id: number) => toHex(id, { size: 32 }).slice(2);
  const cachedDomain = (id: number) => {
    const domain = { name, version: "1", chainId: id, verifyingContract: contracts[key] };
    return domainSeparator({ domain }).slice(2);
  };
  if (
    code.slice(start, start + 64).toLowerCase() !== cachedId(chainId) ||
    code.slice(separator, separator + 64).toLowerCase() !== cachedDomain(chainId)
  )
    return false;
  const normalized =
    code.slice(0, start) +
    cachedId(1) +
    code.slice(start + 64, separator) +
    cachedDomain(1) +
    code.slice(separator + 64);
  return keccak256(normalized as Hex) === runtimeHashes[key];
}
