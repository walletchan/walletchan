import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const pages = "src/pages";
const files = readdirSync(pages, { recursive: true })
  .filter(file => file.endsWith(".mdx"))
  .map(file => join(pages, file));

for (const file of [...files, "vocs.config.ts"]) {
  const lines = readFileSync(file, "utf8").split("\n");
  lines.forEach((line, index) => {
    if (/\u2014|&(?:mdash|#0*8212|#x0*2014);/i.test(line)) {
      console.error(`${file}:${index + 1} Rewrite the sentence without an em dash.`);
      process.exitCode = 1;
    }
  });
}
