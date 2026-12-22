import { concatHex, fromRlp, isAddress, keccak256, toHex, toRlp, type Hex, type SignedAuthorization } from "viem";
import { normalizeGridPlusSignature, verifyGridPlusDigest } from "./verification";

export interface GridPlusAuthorization { contractAddress: Hex; chainId: number; nonce: number }

export function assertGridPlus7702Firmware(firmware: { major: number; minor: number; fix: number }) {
  if (!firmware || ![firmware.major, firmware.minor, firmware.fix].every((n) => Number.isSafeInteger(n) && n >= 0) ||
      (firmware.major === 0 && (firmware.minor < 18 || (firmware.minor === 18 && firmware.fix < 9)))) {
    throw new Error("Update Gridplus firmware to version 0.18.9 or later for EIP-7702.");
  }
}

export function gridPlusAuthorizationPayload(input: GridPlusAuthorization): Hex {
  if (!Number.isSafeInteger(input.chainId) || input.chainId <= 0 || !Number.isSafeInteger(input.nonce) || input.nonce < 0 ||
      !isAddress(input.contractAddress)) throw new Error("Invalid chain-specific EIP-7702 authorization.");
  return concatHex(["0x05", toRlp([toHex(input.chainId), input.contractAddress, input.nonce === 0 ? "0x" : toHex(input.nonce)])]);
}

/** Validate the complete preimage, never an arbitrary digest or reusable chain-zero grant. */
export function validateGridPlusAuthorizationPayload(payload: Hex): void {
  if (!/^0x05[0-9a-fA-F]+$/.test(payload)) throw new Error("Invalid EIP-7702 authorization payload.");
  const fields = fromRlp(`0x${payload.slice(4)}`, "hex");
  if (!Array.isArray(fields) || fields.length !== 3 || fields.some((field) => typeof field !== "string")) {
    throw new Error("Invalid EIP-7702 authorization fields.");
  }
  const [chain, address, nonce] = fields as Hex[];
  const canonical = gridPlusAuthorizationPayload({ contractAddress: address, chainId: Number(BigInt(chain || "0x0")), nonce: Number(nonce === "0x" ? 0n : BigInt(nonce)) });
  if (canonical.toLowerCase() !== payload.toLowerCase()) throw new Error("Noncanonical EIP-7702 authorization.");
}

export async function verifyGridPlusAuthorization(input: GridPlusAuthorization, signature: unknown, address: string): Promise<SignedAuthorization> {
  await verifyGridPlusDigest(keccak256(gridPlusAuthorizationPayload(input)), signature, address);
  const { r, s, yParity } = normalizeGridPlusSignature(signature);
  return { address: input.contractAddress, chainId: input.chainId, nonce: input.nonce, r, s, yParity };
}
