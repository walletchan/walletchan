import type { PrivacyGroth16Proof } from "./messages";

export function proofTuple(proof: PrivacyGroth16Proof) {
  return {
    pA: [BigInt(proof.pi_a[0]), BigInt(proof.pi_a[1])] as const,
    pB: [
      [BigInt(proof.pi_b[0][1]), BigInt(proof.pi_b[0][0])],
      [BigInt(proof.pi_b[1][1]), BigInt(proof.pi_b[1][0])],
    ] as const,
    pC: [BigInt(proof.pi_c[0]), BigInt(proof.pi_c[1])] as const,
  };
}

export function pad32(values: readonly bigint[]): string[] {
  if (values.length > 32) throw new Error("Privacy Pools Merkle proof is too deep");
  return [...values, ...Array<bigint>(32 - values.length).fill(0n)]
    .map((value) => value.toString());
}
