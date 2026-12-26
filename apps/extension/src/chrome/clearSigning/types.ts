import type {
  DescriptorKind,
  Erc7730Descriptor,
} from "@/lib/clearSigning/types";

export interface GetDescriptorMessage extends DescriptorLookup {
  type: "GET_CLEAR_SIGNING_DESCRIPTOR";
}

export interface GetDescriptorResponse {
  descriptor: Erc7730Descriptor | null;
  enabled: boolean;
}

export interface DescriptorLookup {
  chainId: number;
  address: string;
  kind: DescriptorKind;
  selector?: string;
  formatKey?: string;
}

export interface ClearSigningTxLike {
  to?: string;
  data?: string;
  value?: string;
}
