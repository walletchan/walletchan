import { parseArgs } from "node:util";
import { resolve } from "node:path";
import { families, journeys, read, root, select, skill } from "./ui-references.mjs";

const { values, positionals: [key, ...rest] } = parseArgs({
  allowPositionals: true, options: { focus: { type: "boolean" }, help: { type: "boolean" } },
});
if (!key || rest.length || values.help) {
  console.log("pnpm ui:context <family, reference ID or journey> [--focus]\n" + [...families, ...journeys.map(item => item.id)].join(" | "));
  process.exitCode = rest.length ? 1 : 0;
} else {
  const matches = select(key);
  const family = matches[0].family;
  const shared = values.focus ? [] : ["AGENTS.md", "DESIGN.md", skill + "/SKILL.md"];
  for (const file of [...shared, skill + "/references/" + family + ".md"]) {
    console.log("\n" + resolve(root, file) + "\n" + read(file).trim());
  }
  console.log("\nOffline fixtures only — pnpm ui:review " + key + " --matrix");
  console.log("Check the changed path separately if it is absent below. Use the built extension for navigation, submission and history.");
  for (const {id, why, image, source, driver} of matches) {
    console.log("\n" + id + " — " + why + "\n" + source + "\n" + (image ?? resolve(root, "apps/extension/scripts", driver)));
  }
}
