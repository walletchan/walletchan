import { parseArgs } from "node:util";
import { resolve } from "node:path";
import { families, read, root, select, skill } from "./ui-references.mjs";

const { values, positionals: [key, ...rest] } = parseArgs({
  allowPositionals: true, options: { focus: { type: "boolean" }, help: { type: "boolean" } },
});
if (!key || rest.length || values.help) {
  console.log("pnpm ui:context <family or reference ID> [--focus]\n" + families.join(" | "));
  process.exitCode = rest.length ? 1 : 0;
} else {
  const matches = select(key);
  const family = matches[0].family;
  const shared = values.focus ? [] : ["AGENTS.md", "DESIGN.md", skill + "/SKILL.md"];
  for (const file of [...shared, skill + "/references/" + family + ".md"]) {
    console.log("\n" + resolve(root, file) + "\n" + read(file).trim());
  }
  console.log("\nCurrent screens — pnpm ui:review " + key + " --matrix");
  console.log("Current source and archived examples");
  for (const {id, why, image, source} of matches) {
    console.log("\n" + id + " — " + why + "\n" + source + "\n" + image);
  }
}
