import path from "node:path";
import type { Plugin } from "vite";

/** Preserve dependency semantics without dynamic global/function discovery. */
export function gridPlusCspCompatibility(): Plugin {
  return {
    name: "gridplus-csp-compatibility",
    enforce: "pre",
    transform(code, id) {
      if (id.startsWith("\0")) return null;
      const filename = id.split("?")[0];
      if (/\/@metamask\/(utils|controller-utils)\/dist\//.test(filename)) {
        if (code.includes('import $lodash from "lodash";')) {
          return { code: code.replace('import $lodash from "lodash";',
            'import memoize from "lodash/memoize.js"; const $lodash = { memoize };'), map: null };
        }
        if (code.includes('const lodash_1 = require("lodash");')) {
          return { code: code.replace('const lodash_1 = require("lodash");',
            'const lodash_1 = { memoize: require("lodash/memoize.js") };'), map: null };
        }
      }
      if (filename.endsWith("/lodash/_root.js")) {
        if (!code.includes("Function('return this')()")) this.error("Review changed lodash global discovery before shipping.");
        return { code: "module.exports = globalThis;", map: null };
      }
      if (filename.endsWith("/asn1.js/lib/asn1/api.js")) {
        const start = code.indexOf("  var named;\n  try {");
        const end = code.indexOf("  inherits(named, base);", start);
        if (start < 0 || end < 0) this.error("Review changed ASN.1 constructor fallback before shipping.");
        return { code: code.slice(0, start) + "  var named = function (entity) { this._initNamed(entity); };\n" + code.slice(end), map: null };
      }
      return null;
    },
  };
}

/** Disabled builds preserve public account codecs without SDK authority. */
export function gridPlusReleaseBoundary(root: string, enabled: boolean): Plugin {
  const unavailable = path.join(root, "src/chrome/gridplus/unavailable.ts");
  const modules = new Set(["client.ts", "signing.ts", "accountHandlers.ts", "sdk.ts"]
    .map((file) => path.join(root, "src/chrome/gridplus", file)));
  modules.add(path.join(root, "src/chrome/background/gridplusRouter.ts"));
  return {
    name: "gridplus-release-boundary", enforce: "pre",
    resolveId(source, importer) {
      if (enabled || !importer || !source.startsWith(".")) return null;
      const candidate = path.resolve(path.dirname(importer.split("?")[0]), source);
      return modules.has(candidate.endsWith(".ts") ? candidate : `${candidate}.ts`) ? unavailable : null;
    },
    generateBundle(_options, bundle) {
      if (enabled) return;
      for (const entry of Object.values(bundle)) {
        if (entry.type === "chunk" && Object.keys(entry.modules).some((id) => id.includes("/gridplus-sdk/"))) {
          this.error("GridPlus SDK entered a disabled release build.");
        }
      }
    },
  };
}
