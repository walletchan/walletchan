import { chainAnnouncement } from "../chainAnnouncement";

export const runtime = "edge";

export function GET() {
  return chainAnnouncement("BNB Chain", "https://cryptologos.cc/logos/bnb-bnb-logo.svg?v=040");
}
