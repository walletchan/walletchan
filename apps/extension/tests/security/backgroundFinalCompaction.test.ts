import assert from "node:assert/strict";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { build } from "vite";
import { compactGeneratedBackground } from "../../scripts/build/compactExecutable";

async function fixture(format: "es" | "iife", sourcemap: boolean | "inline" | "hidden", compact = true) {
  const result = await build({
    configFile: false,
    logLevel: "silent",
    publicDir: false,
    plugins: [
      {
        name: "fixture",
        resolveId: id => id === "entry" ? id : null,
        load: id => id === "entry" ? `
          function namedGuard(value) {
            return value === "allow";
          }
          globalThis.outcome = [namedGuard.name, namedGuard("deny"), namedGuard("allow")];
        ` : null,
      },
      compact && compactGeneratedBackground(),
    ],
    build: {
      write: false,
      minify: "terser",
      terserOptions: { keep_fnames: true, keep_classnames: true },
      sourcemap,
      lib: { entry: "entry", name: "fixture", formats: [format] },
      rollupOptions: { input: "entry", output: { entryFileNames: "background.js" } },
    },
  });
  const bundle = Array.isArray(result) ? result[0] : result;
  assert.ok("output" in bundle);
  const { output } = bundle;
  return output.map(file => file.type === "chunk" ? file.code : file.source);
}

for (const format of ["es", "iife"] as const) {
  test(`final ${format} background compaction removes whitespace and preserves execution`, async () => {
    const [code] = await fixture(format, false);
    assert.equal(typeof code, "string");
    assert.doesNotMatch(code.trim(), /\n/);
    const context = { outcome: [] };
    runInNewContext(code, context);
    assert.deepEqual([...context.outcome], ["namedGuard", false, true]);
  });

  for (const mode of [true, "inline", "hidden"] as const) {
    test(`mapped ${format} background output is unchanged (sourcemap: ${mode})`, async () => {
      assert.deepEqual(await fixture(format, mode), await fixture(format, mode, false));
    });
  }
}
