import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

export function createVaultTestServer() {
  const extensionRoot = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  );
  return createServer({
    root: extensionRoot,
    configFile: false,
    server: {
      middlewareMode: true,
      hmr: { port: 20_000 + (process.pid % 10_000) },
      watch: { ignored: ["**/build/**", "**/build-firefox/**"] },
    },
    optimizeDeps: { noDiscovery: true },
    resolve: { alias: { "@": path.join(extensionRoot, "src") } },
    plugins: [
      {
        name: "vault-test-gas-cycle",
        resolveId(source, importer) {
          return source === "./gasEstimation" &&
            importer?.endsWith("/chrome/txHandlers.ts")
            ? "\0vault-test-gas-cycle"
            : null;
        },
        load(id) {
          return id === "\0vault-test-gas-cycle"
            ? "export const bumpGasForEip7702Auth = (gas) => gas;"
            : null;
        },
      },
    ],
  });
}
