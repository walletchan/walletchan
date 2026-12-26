import { spawn } from "node:child_process";
import type { TestContext } from "node:test";

export function startRescueNode(t: TestContext, chainId: number, baseFee?: string) {
  const node = spawn("anvil", [
    "--chain-id",
    String(chainId),
    "--hardfork",
    "prague",
    "--host",
    "127.0.0.1",
    "--port",
    "0",
    ...(baseFee === undefined ? [] : ["--block-base-fee-per-gas", baseFee]),
  ]);
  t.after(() => {
    node.kill();
  });
  return new Promise<string>((resolve, reject) => {
    node.on("error", reject);
    node.on("exit", () => reject(Error("Anvil exited")));
    node.stdout.on("data", (chunk) => {
      const port = /Listening on 127\.0\.0\.1:(\d+)/.exec(String(chunk))?.[1];
      if (port) resolve("http://127.0.0.1:" + port);
    });
  });
}
