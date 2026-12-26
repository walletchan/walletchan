import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { directory, examples, families, journeys, read, root, select, skill, topics } from "./ui-references.mjs";

// Limit the shared instructions and one screen family. Technical domains load on demand.
const budgets = {
  "AGENTS.md": [250, 20],
  "DESIGN.md": [220, 16],
  ".agents/skills/walletchan-docs/SKILL.md": [100, 6],
  ".agents/skills/walletchan-retro/SKILL.md": [100, 6],
  "_docs/IMPLEMENTATION.md": [250, 22],
  "_docs/SECURITY.md": [240, 20],
  "_docs/STYLING.md": [220, 16],
  "_docs/AGENT_REFERENCE.md": [560, 40],
  "_docs/WARM_MIDNIGHT.md": [30, 2],
  [skill + "/SKILL.md"]: [120, 7],
  [directory + "/README.md"]: [50, 4],
};
const guides = skill + "/references";
const domains = ["_docs/implementation", "_docs/security"];
const markdown = folder => readdirSync(join(root, folder))
  .filter(name => name.endsWith(".md")).map(name => join(folder, name));
for (const file of markdown(guides)) budgets[file] = [160, 10];

const errors = [];
function check(ok, message) { if (!ok) errors.push(message); }
const bytes = file => Buffer.byteLength(read(file));
const journal = /^#{1,6}\s+.*(?:\b20\d\d-\d\d-\d\d\b|\b(?:change ?log|self[- ]audit|slop audit|session (?:log|notes)|revision history)\b)/im;
const prose = text => text.replace(/^```[^\n]*\n[\s\S]*?^```[ \t]*$/gm, "");
for (const [file, [lines, kib]] of Object.entries(budgets)) {
  const body = read(file);
  const length = body.replace(/\n$/, "").split("\n").length;
  check(length <= lines && bytes(file) <= kib * 1024,
    file + " exceeds " + lines + " lines or " + kib + " KiB. Trim or move detail to its owner.");
  check(!journal.test(prose(body)), file + " contains a history or audit heading. Keep history in Git.");
}

// Check repository-relative links and heading fragments in the active guides.
const files = [...Object.keys(budgets), ...domains.flatMap(markdown)];
function slug(heading) {
  return heading.toLowerCase().trim().replace(/[^\p{L}\p{N}\s_-]/gu, "").replaceAll(" ", "-");
}
for (const file of files) {
  const body = prose(read(file)).replace(/`[^`\n]*`/g, "");
  for (const [, href] of body.matchAll(/\]\(([^\s)]+)\)/g)) {
    if (/^(?:[a-z]+:|\/\/)/i.test(href)) continue;
    const [path, fragment] = decodeURIComponent(href).split("#");
    const target = path ? resolve(root, dirname(file), path) : join(root, file);
    const local = relative(root, target);
    if (local === ".." || local.startsWith(".." + sep) || !existsSync(target)) {
      errors.push(file + " has a broken link to " + href);
    } else if (fragment && target.endsWith(".md")) {
      const text = prose(read(target));
      const headings = [...text.matchAll(/^#{1,6}\s+(.+)$/gm)].map(m => slug(m[1]));
      check(headings.includes(fragment) || text.includes('id="' + fragment + '"'),
        file + " has a missing anchor in " + href);
    }
  }
}
for (const folder of domains) {
  const index = read("_docs/" + folder.slice(6).toUpperCase() + ".md");
  for (const file of markdown(folder)) {
    check(index.includes(file.slice(6)), file + " is missing from its map.");
    check(bytes(file) <= 72 * 1024, file + " exceeds 72 KiB. Split by responsibility and update its map.");
  }
}

const common = ["AGENTS.md", "DESIGN.md", skill + "/SKILL.md"];
const commonBytes = common.reduce((n, file) => n + bytes(file), 0);
const maxContext = 40 * 1024;
let largest = 0;
const ids = new Set();
for (const file of markdown(guides)) {
  check(families.some(family => file === guides + "/" + family + ".md"), "Missing manifest entry for " + file);
}
check(examples.length <= 25, "Choose fewer examples or retire a redundant reference.");
for (const family of families) {
  const guide = guides + "/" + family + ".md";
  check(/^[a-z0-9-]+$/.test(family), "Invalid family — " + family);
  check(read(skill + "/SKILL.md").includes("(references/" + family + ".md)"), "Unrouted " + family);
  const size = commonBytes + bytes(guide);
  largest = Math.max(largest, size);
  check(size <= maxContext, "UI context exceeds " + maxContext + " bytes for " + family + ". Trim shared instructions or this guide.");
  check(examples.some(item => item.family === family), "Missing references for " + family);
}
for (const {id, image, source, family, route, scenario, why} of examples) {
  check(/^[a-z0-9-]+$/.test(id) && !ids.has(id) && !families.includes(id), "Invalid or duplicate ID — " + id);
  ids.add(id);
  check(existsSync(source) && route && scenario && why, "Incomplete reference — " + id);
  check(read(guides + "/" + family + ".md").includes("/" + id + ".png)"), "Unlinked image — " + id);
  const png = readFileSync(image);
  check(png.length > 33 && png.subarray(0,8).toString("hex") === "89504e470d0a1a0a" &&
    png.readUInt32BE(16) === 360 && png.readUInt32BE(20) === 600, "Expected 360×600 PNG — " + id);
}
for (const name of readdirSync(join(root, directory)).filter(name => name.endsWith(".png")))
  check(ids.has(name.slice(0, -4)), "Orphaned reference — " + name);

for (const { id, family, source, driver, route, scenario, why } of journeys) {
  check(/^[a-z0-9-]+$/.test(id) && !ids.has(id) && !families.includes(id), "Invalid or duplicate journey — " + id);
  ids.add(id);
  check(families.includes(family) && existsSync(source) && route && scenario && why &&
    existsSync(join(root, "apps/extension/scripts", driver)), "Incomplete UI journey — " + id);
  check(read(guides + "/" + family + ".md").includes("ui:review " + id + " --matrix"), "Unrouted journey — " + id);
}

for (const [topic, target] of topics) {
  check(/^[a-z0-9-]+$/.test(topic) && !ids.has(topic) && !families.includes(topic),
    "Invalid or conflicting UI topic — " + topic);
  const expected = examples.filter(item => item.family === target || item.id === target);
  if (!expected.length) {
    errors.push("Missing UI topic target — " + topic + " → " + target);
    continue;
  }
  const matches = select(topic);
  check(matches.length === expected.length && matches.every((item, i) => item.id === expected[i].id),
    "Wrong UI references for " + topic + " → " + target);
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exitCode = 1;
} else {
  console.log(`Checked ${files.length} guides, ${families.length} UI families, ${examples.length} references and ${journeys.length} offline ${journeys.length === 1 ? "journey" : "journeys"}. Largest UI reading set: ${largest}/${maxContext} bytes.`);
}
