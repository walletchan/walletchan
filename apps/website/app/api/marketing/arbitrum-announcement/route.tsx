import { chainAnnouncement } from "../chainAnnouncement";

export const runtime = "edge";

export function GET() {
  return chainAnnouncement("Arbitrum", "https://cryptologos.cc/logos/arbitrum-arb-logo.svg?v=040");
}
