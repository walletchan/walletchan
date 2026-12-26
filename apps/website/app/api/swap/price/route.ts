import type { NextRequest } from "next/server";
import { handleSwap } from "../handleSwap";

export function GET(request: NextRequest) {
  return handleSwap(request, "price");
}
