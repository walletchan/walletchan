import { minify } from "terser";
import type { Plugin } from "vite";

/** Vite skips Terser for ES library output; this is a final executable, not a library. */
export function compactExecutable(target: "background" | "offscreen", shortenLocals = target === "offscreen"): Plugin {
  return {
    name: `compact-${target}-formatting`,
    apply: "build",
    enforce: "post",
    async renderChunk(code, chunk, output) {
      if (output.format !== "es" || chunk.fileName !== `${target}.js`) return null;
      const result = await minify(code, {
        module: true,
        // Compact boolean expressions without broader optimization.
        compress: { defaults: false, booleans: true },
        // Opt-in GridPlus bundles can shorten local variables.
        // Property names, class names and function names remain stable.
        mangle: shortenLocals,
        keep_classnames: true,
        keep_fnames: true,
        format: { comments: "some" },
        sourceMap: !!output.sourcemap,
      });
      if (!result.code) throw new Error(`${target} formatting produced no code`);
      return {
        code: result.code,
        map: typeof result.map === "string"
          ? result.map
          : result.map ? JSON.stringify(result.map) : null,
      };
    },
  };
}
