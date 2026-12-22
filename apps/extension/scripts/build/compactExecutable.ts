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

async function compactBackgroundSyntax(code: string, isModule: boolean) {
  const result = await minify(code, {
    compress: false,
    mangle: false,
    module: isModule,
    format: { comments: false },
  });
  if (!result.code) throw new Error("Background syntax compaction produced no code");
  return result.code;
}

export function compactGeneratedBackground(): Plugin {
  return {
    name: "compact-generated-background",
    enforce: "post",
    // Firefox already gets Vite's final IIFE minification. Preserve its input.
    async renderChunk(code, chunk, output) {
      if (output.format !== "iife" || output.sourcemap || chunk.fileName !== "background.js") return null;
      return { code: await compactBackgroundSyntax(code, false), map: null };
    },
    // Vite reformats ES library chunks after renderChunk. Compact only the
    // final Chrome executable and leave Rollup's mapped output intact.
    async generateBundle(output, bundle) {
      if (output.format !== "es" || output.sourcemap) return;
      const background = bundle["background.js"];
      if (!background || background.type !== "chunk") {
        this.error("Missing background executable");
      }
      background.code = await compactBackgroundSyntax(background.code, true);
    },
  };
}
