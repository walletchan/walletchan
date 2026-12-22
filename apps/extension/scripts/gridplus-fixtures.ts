import { execFileSync } from "node:child_process";
import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Abi, Hex } from "viem";

/** Local test artifacts only. Neither bytecode nor keys enter the extension build. */
export async function compileGridPlusFixtures() {
  const dir = await mkdtemp(path.join(tmpdir(), "gridplus-atomic-"));
  try {
    await cp(new URL("../tests/gridplus/fixtures/Atomic.sol", import.meta.url), path.join(dir, "Atomic.sol"));
    execFileSync("forge", ["build", "--root", dir, "--contracts", ".", "--out", "out", "--evm-version", "cancun"], { stdio: "pipe" });
    const read = async (name: string) => {
      const artifact = JSON.parse(await readFile(path.join(dir, "out", "Atomic.sol", name + ".json"), "utf8"));
      return { abi: artifact.abi as Abi, code: artifact.deployedBytecode.object as Hex };
    };
    return { Atomic: await read("Atomic"), Token: await read("Token") };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
