import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { fileURLToPath } from "node:url";
import test from "node:test";
import ts from "typescript";
import { loadConfigFromFile } from "vite";

test("Chrome includes GridPlus by default and Firefox excludes the signer and simulator", async () => {
  const root = new URL("../../", import.meta.url);
  const source = await readFile(new URL("src/app/buildFeatures.ts", root), "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const env = process.env;
  try {
    for (const firefox of [false, true]) {
      for (const simulator of [false, true]) {
        process.env = { ...env };
        delete process.env.BROWSER;
        delete process.env.VITE_GRIDPLUS_SIMULATOR;
        if (firefox) process.env.BROWSER = "firefox";
        if (simulator) process.env.VITE_GRIDPLUS_SIMULATOR = "true";
        const result = await loadConfigFromFile(
          { command: "build", mode: "production" },
          fileURLToPath(new URL("vite.config.ts", root)),
        );
        const defines = result?.config.define;
        assert.ok(defines);
        const context = { exports: {} as { GRIDPLUS_BUILD_ENABLED?: boolean },
          __WALLETCHAN_FIREFOX_BUILD__: JSON.parse(defines.__WALLETCHAN_FIREFOX_BUILD__) };
        runInNewContext(code, context);
        assert.equal(context.exports.GRIDPLUS_BUILD_ENABLED, !firefox);
        assert.equal(JSON.parse(defines.__WALLETCHAN_GRIDPLUS_SIMULATOR__), simulator && !firefox);
      }
    }
  } finally {
    process.env = env;
  }
});
