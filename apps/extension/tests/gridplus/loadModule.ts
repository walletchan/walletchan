import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import ts from "typescript";

export async function loadModule(
  relative: string,
  mocks: Record<string, unknown> | ((name: string) => unknown),
  globals: Record<string, unknown> = {},
) {
  const source = await readFile(new URL(relative, import.meta.url), "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} as any };
  const resolve = typeof mocks === "function" ? mocks : (name: string) => {
    assert.ok(mocks[name], `unexpected dependency ${name}`);
    return mocks[name];
  };
  runInNewContext(`(function(require,module,exports) { ${code}\n})`, globals)(
    resolve, module, module.exports,
  );
  return module.exports;
}
