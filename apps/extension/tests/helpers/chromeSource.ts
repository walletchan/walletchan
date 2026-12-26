import { readFile } from "node:fs/promises";

export const CHROME_ROOT = new URL("../../src/chrome/", import.meta.url);

export async function source(path: string): Promise<string> {
  return readFile(new URL(path, CHROME_ROOT), "utf8");
}
