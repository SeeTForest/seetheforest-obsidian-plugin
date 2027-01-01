// Pre-release gate: verifies a passed full CI receipt BEFORE tagging or creating
// a GitHub Release so dirty builds, commit drift, or extra ZIP assets fail locally.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkContract } from "./ci-contract.mjs";
import { COMMUNITY_FILES, verifyRuntimeDirectory } from "./package-validation.mjs";

const REQUIRED_FULL_PHASES = [
  "contract",
  "snapshot",
  "atlas-preflight",
  "install",
  "lint",
  "typecheck",
  "test",
  "test:ci",
  "build",
  "verify:package",
  "verify:installed-runtime",
  "benchmark",
  "archive",
];

export async function findLatestFullCiRun(root) {
  const ciRoot = path.join(root, "artifacts/validation/ci");
  const entries = (await readdir(ciRoot, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory() && entry.name.startsWith("full-"));
  if (!entries.length) {
    throw Error("No full CI run found under artifacts/validation/ci/; run npm run ci:full first");
  }
  const ranked = await Promise.all(
    entries.map(async (entry) => {
      const dir = path.join(ciRoot, entry.name);
      const info = await stat(dir);
      return { dir, mtimeMs: info.mtimeMs };
    }),
  );
  ranked.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return ranked[0].dir;
}

export async function verifyReleaseReady(root, runDir, gitInspector) {
  const resolvedRun = path.resolve(runDir);
  const receiptPath = resolvedRun.endsWith("receipt.json")
    ? resolvedRun
    : path.join(resolvedRun, "receipt.json");
  const baseDir = path.dirname(receiptPath);
  const receipt = JSON.parse(await readFile(receiptPath, "utf8"));

  assert.equal(receipt.mode, "full", "Release requires a full CI receipt (npm run ci:full)");
  assert.equal(receipt.status, "passed", "Full CI receipt did not pass");
  for (const phaseName of REQUIRED_FULL_PHASES) {
    assert.equal(
      receipt.phases?.find((p) => p.name === phaseName)?.status,
      "passed",
      `Missing passed full CI phase: ${phaseName}`,
    );
  }
  assert.equal(receipt.atlas?.signatureVerified, true, "Atlas signature must be verified");
  assert.equal(receipt.atlas?.hostApiVerified, true, "Atlas host API must be verified");
  assert.match(receipt.source?.commit ?? "", /^[0-9a-f]{40}$/, "Receipt lacks a clean Git commit SHA");
  assert.equal(receipt.source?.dirty, false, "Release receipt was built from a dirty working tree; commit first, then re-run npm run ci:full");

  const contract = await checkContract(root);
  const workspace = path.join(baseDir, "workspace");
  const distDir = path.join(workspace, "dist/seetheforest-atlas");
  const integrity = JSON.parse(
    await readFile(path.join(workspace, "outputs/package-integrity.json"), "utf8"),
  );
  assert.deepEqual(integrity, receipt.packageIntegrity, "Workspace integrity differs from receipt");
  assert.equal(integrity.version, contract.manifest.version, "Receipt version differs from current manifest.json");
  assert.equal(integrity.atlas.version, contract.atlas.version, "Receipt Atlas version differs from vendor/atlas.lock.json");
  assert.equal(integrity.atlas.sha256, contract.atlas.sha256, "Receipt Atlas SHA-256 differs from vendor/atlas.lock.json");
  await verifyRuntimeDirectory(distDir, integrity);

  const inspectGit = gitInspector ?? ((args) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8", windowsHide: true }).trim());
  const head = inspectGit(["rev-parse", "HEAD"]);
  const status = inspectGit(["status", "--porcelain"]);
  assert.equal(status, "", "Working tree currently has uncommitted changes");
  assert.equal(head, receipt.source.commit, "Current HEAD differs from the commit tested by this CI receipt");

  let existingTagCommit = null;
  try {
    existingTagCommit = inspectGit(["rev-parse", "--verify", `refs/tags/${integrity.version}^{commit}`]);
  } catch {
    existingTagCommit = null;
  }
  if (existingTagCommit !== null && existingTagCommit !== head) {
    throw Error(`Git tag ${integrity.version} already exists on a different commit (${existingTagCommit})`);
  }

  const relDist = path.relative(root, distDir).replaceAll("\\", "/");
  const assets = COMMUNITY_FILES.map((name) => ({
    name,
    path: `${relDist}/${name}`,
    sha256: integrity.files[name],
  }));

  return {
    ready: true,
    pluginVersion: integrity.version,
    commit: head,
    tagState: existingTagCommit ? "matches-head" : "not-created",
    atlas: {
      version: integrity.atlas.version,
      sha256: integrity.atlas.sha256,
      sourceCommit: receipt.atlas.sourceCommit ?? null,
    },
    receipt: path.relative(root, receiptPath).replaceAll("\\", "/"),
    assets,
    commands: {
      tag: `git tag -a ${integrity.version} ${head} -m "Release ${integrity.version}"`,
      push: `git push origin main refs/tags/${integrity.version}`,
      // Upload ONLY the three community runtime files; uploading the ZIP breaks verify-release.mjs.
      release: `gh release create ${integrity.version} ${assets.map((a) => `"${a.path}"`).join(" ")} --repo SeeTForest/seetheforest-obsidian-plugin --verify-tag --title "${integrity.version}"`,
      verifyPublished: `node scripts/verify-release.mjs "${path.relative(root, baseDir).replaceAll("\\", "/")}"`,
    },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.length > 3) {
      throw Error("Usage: npm run verify:release-ready -- [artifacts/validation/ci/full-XXXXXX]");
    }
    const root = fileURLToPath(new URL("../", import.meta.url));
    const target = process.argv[2]
      ? path.resolve(root, process.argv[2])
      : await findLatestFullCiRun(root);
    const report = await verifyReleaseReady(root, target);
    console.log(JSON.stringify(report, null, 2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
