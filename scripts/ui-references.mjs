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

export function select(key) {
  const journey = journeys.find(item => key === item.id);
  if (journey) return [journey];
  const items = examples.filter(item => !key || key === item.family || key === item.id);
  if (!items.length) throw Error("Choose a reference ID, family or journey — " + [...families, ...journeys.map(item => item.id)].join(", "));
  return items;
}
