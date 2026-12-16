import { writeFile } from "node:fs/promises";
import { buildClearSigningBundle } from "../lib/clearSigningBundle";
import { fetchRegistryBytes, REGISTRY_ARCHIVE_URL, REGISTRY_MAX_ARCHIVE_BYTES } from "../lib/clearSigningRegistry";

async function main() {
  const destination = process.argv[2];
  if (!destination) throw new Error("Pass an output JSON path");
  const archive = await fetchRegistryBytes(REGISTRY_ARCHIVE_URL, REGISTRY_MAX_ARCHIVE_BYTES);
  await writeFile(destination, await buildClearSigningBundle(archive));
}
void main();
