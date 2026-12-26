import { readdir } from "node:fs/promises";

export type SourceFile = {
  path: string;
  url: URL;
};

export async function collectSourceFiles(
  directory: URL,
  relativeDirectory = "",
): Promise<SourceFile[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry): Promise<SourceFile[]> => {
      const relativePath = relativeDirectory
        ? `${relativeDirectory}/${entry.name}`
        : entry.name;
      if (entry.isDirectory()) {
        return collectSourceFiles(
          new URL(`${entry.name}/`, directory),
          relativePath,
        );
      }
      if (entry.isFile() && /\.(?:ts|tsx)$/.test(entry.name)) {
        return [{ path: relativePath, url: new URL(entry.name, directory) }];
      }
      return [];
    }),
  );
  return nested.flat();
}
