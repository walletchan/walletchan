import type { PreviewRouteDefinition } from "./routeRegistry";

export const gasTankRoute: PreviewRouteDefinition = {
  label: "Gas Tank",
  defaultScenario: "overview",
  scenarios: [
    "overview", "empty", "top-up", "withdraw", "swap", "bridge",
    "refill", "history", "how-it-works", "transfer-issues",
  ],
  wallets: ["seedPhrase"],
  fidelity: "synthetic",
};
