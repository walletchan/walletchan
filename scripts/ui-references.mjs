import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("../", import.meta.url));
export const skill = ".agents/skills/walletchan-ui";
export const directory = "_docs/design/references";
export const read = file => readFileSync(resolve(root, file), "utf8");
const manifest = JSON.parse(read(directory + "/manifest.json"));
export const revision = manifest.revision;
export const families = Object.keys(manifest.examples);
export const examples = Object.entries(manifest.examples).flatMap(([family, rows]) =>
  rows.map(([id, route, scenario, component, why, action]) => ({
    family, id, route, scenario, why, action,
    image: resolve(root, directory, id + ".png"),
    source: resolve(root, "apps/extension/src/components", component + ".tsx"),
  }))
);

// Live journeys have no approved archive. Keep them out of the reference gallery.
export const journeys = [{
  id: "rescue", family: "confirmations", route: "rescue", scenario: "default",
  source: resolve(root, "apps/extension/src/components/Rescue/RescueFunds.tsx"),
  why: "Full tab → accounts → asset tabs → two failed networks → retry → remove one → Back. Stops before signing.",
  driver: "rescue-qa.mjs",
}];

// Topics point directly to the closest fixture or family, never another topic.
export const topics = new Map([
  ["portfolio", "home"], ["chart", "home"], ["holdings", "home"],
  ["transactions", "history"], ["tx-detail", "activity"],
  ["fees", "tx-fees"], ["approval", "tx-approval"], ["batch", "batch-swap"],
  ["transfer", "send"], ["token-picker", "sell-token"], ["network-picker", "sell-chain"],
]);

export const choices = [
  "Families — " + families.join(", "),
  "References — " + examples.map(item => item.id).join(", "),
  "Topics — " + Array.from(topics, ([name, target]) => name + " → " + target).join(", "),
  "Offline journeys (use --matrix for review) — " + journeys.map(item => item.id).join(", "),
].join("\n");

export function select(key) {
  key = topics.get(key) ?? key;
  const journey = journeys.find(item => key === item.id);
  if (journey) return [journey];
  const items = examples.filter(item => !key || key === item.family || key === item.id);
  if (!items.length) throw Error("Unknown UI topic " + key + "\n" + choices);
  return items;
}
