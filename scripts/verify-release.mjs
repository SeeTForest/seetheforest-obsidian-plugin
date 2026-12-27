import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFile, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { COMMUNITY_FILES, verifyRuntimeDirectory } from "./package-validation.mjs";

// Only locally rebuilt bytes are eligible. Never sign a digest from the release alone.
export function releaseSubjects(receipt, release, commit) {
  assert.equal(receipt.mode, "full");
  assert.equal(receipt.status, "passed");
  assert.match(commit, /^[0-9a-f]{40}$/);
  assert.equal(receipt.source.commit, commit);
  assert.equal(receipt.source.dirty, false);
  assert.equal(release.draft, false);
  assert.equal(release.prerelease, false);
  const { version, files } = receipt.packageIntegrity;
  assert.match(version, /^\d+\.\d+\.\d+$/);
  assert.equal(release.tag_name, version);
  assert.equal(release.assets.length, COMMUNITY_FILES.length);
  return COMMUNITY_FILES.map(name => {
    const digest = "sha256:" + files[name];
    assert.match(digest, /^sha256:[0-9a-f]{64}$/);
    const asset = release.assets.find(a => a.name === name);
    assert.equal(asset?.state, "uploaded", name);
    assert.equal(asset.digest, digest, name);
    return { name, digest };
  });
}

if (path.resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const dir = path.resolve(process.argv[2] ?? ".");
  const receipt = JSON.parse(await readFile(path.join(dir, "receipt.json"), "utf8"));
  const version = receipt.packageIntegrity.version;
  assert.match(version, /^\d+\.\d+\.\d+$/);
  await verifyRuntimeDirectory(path.join(dir, "workspace/dist/seetheforest-atlas"), receipt.packageIntegrity);
  const commit = execFileSync("git", ["rev-parse", "--verify", "refs/tags/" + version + "^{commit}"],
    { cwd: root, encoding: "utf8" }).trim();
  const release = JSON.parse(execFileSync("gh", ["api",
    "repos/SeeTForest/seetheforest-obsidian-plugin/releases/tags/" + version], { encoding: "utf8" }));
  const subjects = JSON.stringify(releaseSubjects(receipt, release, commit));
  if (process.env.GITHUB_OUTPUT) {
    assert.equal(process.env.GITHUB_SHA, commit);
    assert.equal(process.env.GITHUB_REF, "refs/tags/" + version);
    await appendFile(process.env.GITHUB_OUTPUT, "subjects=" + subjects + "\n");
  }
  console.log(subjects);
}
