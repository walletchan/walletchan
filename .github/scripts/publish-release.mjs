import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";

const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const execute = (command, args) => execFileSync(command, args, { encoding: "utf8" });

// GitHub may mark a release immutable before its attestation is readable.
async function verifyWithBackoff(verify, tag, commit, wait) {
  const pending = `no attestations for tag ${tag} (sha1:${commit})`;
  for (const seconds of [5, 10, 20, 40, 60, 60]) {
    try {
      return verify();
    } catch (error) {
      if (error.stderr?.trim() !== pending) throw error;
      console.log(`Waiting ${seconds}s for the GitHub attestation for ${tag}`);
      await wait(seconds * 1000);
    }
  }
  verify(); // Surface the final CLI error if GitHub still has no attestation.
}

export async function publishRelease({ tag, notes, repository, cwd = process.cwd(), run = execute, wait = sleep }) {
  if (!/^v\d+\.\d+\.\d+$/.test(tag ?? "")) throw new Error("Expected a vX.Y.Z release tag");
  if (repository !== "walletchan/walletchan") throw new Error("Unexpected release repository");
  const gh = (...args) => run("gh", [...args, "--repo", repository]);
  const api = (endpoint, filter) => JSON.parse(run("gh", [
    "api", `repos/${repository}/${endpoint}`, ...(filter ? ["--jq", filter] : []),
  ]));
  const commit = run("git", ["rev-parse", "HEAD"]).trim();
  const checkTag = () => {
    if (api(`commits/${tag}`, "{sha: .sha}").sha !== commit) throw new Error("Remote release tag differs from built source");
  };
  checkTag();
  const findRelease = () => {
    try {
      return api(`releases/tags/${tag}`);
    } catch (error) {
      let status;
      try { status = JSON.parse(String(error.stdout)).status; } catch { /* Preserve transport errors. */ }
      if (Number(status) !== 404) throw error;
    }
    // The by-tag endpoint can hide drafts, even from a Contents-write token.
    const pages = JSON.parse(run("gh", [
      "api", `repos/${repository}/releases?per_page=100`, "--paginate", "--slurp",
    ]));
    const matches = pages.flat().filter((release) => release.tag_name === tag);
    if (matches.length > 1) throw new Error("Multiple releases match the source tag");
    return matches[0];
  };
  const existing = findRelease();
  if (existing && !existing.draft) {
    throw new Error("Release is already published; verify it instead of rebuilding or replacing its assets");
  }

  const directory = path.join(cwd, "apps/extension/zip");
  const names = [`walletchan-${tag}.zip`, `walletchan-firefox-${tag}.zip`];
  const hashes = new Map(names.map((name) => {
    const bytes = readFileSync(path.join(directory, name));
    if (!bytes.length) throw new Error(`Empty release artifact: ${name}`);
    return [name, digest(bytes)];
  }));
  const checksums = names.map((name) => `${hashes.get(name)}  ${name}\n`).join("");
  writeFileSync(path.join(directory, "SHA256SUMS"), checksums);
  names.push("SHA256SUMS");
  hashes.set("SHA256SUMS", digest(Buffer.from(checksums)));
  readFileSync(notes); // Fail before creating a draft if release notes are unavailable.

  if (!existing) {
    gh("release", "create", tag, "--draft", "--verify-tag", "--target", commit,
      "--title", tag, "--notes-file", notes);
  } else {
    gh("release", "edit", tag, "--title", tag, "--notes-file", notes);
  }
  gh("release", "upload", tag, ...names.map((name) => path.join(directory, name)), "--clobber");
  const draft = findRelease();
  if (!draft?.draft) throw new Error("Release was published before asset verification");
  const actualNames = draft.assets.map((asset) => asset.name).sort();
  if (JSON.stringify(actualNames) !== JSON.stringify([...names].sort())) {
    throw new Error("Draft must contain exactly the Chrome ZIP, Firefox ZIP and SHA256SUMS");
  }
  const downloaded = mkdtempSync(path.join(os.tmpdir(), "walletchan-release-verify-"));
  try {
    gh("release", "download", tag, "--dir", downloaded);
    for (const name of names) {
      if (digest(readFileSync(path.join(downloaded, name))) !== hashes.get(name)) {
        throw new Error(`Uploaded release artifact differs from local build: ${name}`);
      }
    }
    checkTag();
    gh("release", "edit", tag, "--draft=false");
    if (api(`releases/tags/${tag}`).immutable !== true) {
      throw new Error("Published release is not immutable; check repository release settings");
    }
    const verify = (...args) => verifyWithBackoff(() => gh("release", ...args), tag, commit, wait);
    await verify("verify", tag);
    for (const name of names) await verify("verify-asset", tag, path.join(downloaded, name));
  } finally {
    rmSync(downloaded, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await publishRelease({ tag: process.argv[2], notes: process.argv[3], repository: process.env.GITHUB_REPOSITORY });
}
