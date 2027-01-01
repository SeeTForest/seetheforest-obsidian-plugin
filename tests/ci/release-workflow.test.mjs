import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { hash } from "../../scripts/atlas-verification.mjs";
import { syncPluginVersion } from "../../scripts/sync-version.mjs";
import { verifyReleaseReady } from "../../scripts/prepare-release.mjs";
import { installToTestVault } from "../../scripts/install-test-vault.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));

async function createContractFixture() {
  const dir = await mkdtemp(path.join(tmpdir(), "stf-release-gate-"));
  await mkdir(path.join(dir, "vendor"), { recursive: true });
  for (const name of [
    "package.json",
    "package-lock.json",
    "manifest.json",
    "versions.json",
    "vendor/atlas.lock.json",
    "LICENSE",
    "LICENSE-SCOPE.txt",
    "ATLAS-RUNTIME-PERMISSION.txt",
  ]) {
    await copyFile(path.join(root, name), path.join(dir, name));
  }
  const pkg = JSON.parse(await readFile(path.join(dir, "package.json"), "utf8"));
  const lock = JSON.parse(await readFile(path.join(dir, "package-lock.json"), "utf8"));
  const atlas = JSON.parse(await readFile(path.join(dir, "vendor/atlas.lock.json"), "utf8"));
  pkg.dependencies["@seetheforest/atlas"] = "file:vendor/atlas.tgz";
  lock.packages[""].dependencies["@seetheforest/atlas"] = "file:vendor/atlas.tgz";
  lock.packages["node_modules/@seetheforest/atlas"] = {
    version: atlas.version,
    license: "SEE LICENSE IN LICENSE",
  };
  await writeFile(path.join(dir, "package.json"), JSON.stringify(pkg, null, 2) + "\n");
  await writeFile(path.join(dir, "package-lock.json"), JSON.stringify(lock, null, 2) + "\n");
  await writeFile(path.join(dir, "README.md"), `Plugin **${pkg.version}** guide.\n`);
  return dir;
}

function createSyntheticRuntimeFiles(version, atlas) {
  const worker = Buffer.alloc(96, 1);
  const wasm = Buffer.from([
    0, 97, 115, 109, 1, 0, 0, 0,
    ...Buffer.alloc(88, 0),
  ]);
  const layout = Buffer.alloc(96, 2);
  const embeddedAssets = {
    worker: { bytes: worker.length, sha256: hash(worker) },
    wasm: { bytes: wasm.length, sha256: hash(wasm) },
    layout: { bytes: layout.length, sha256: hash(layout) },
  };
  const notices = "MIT License\nAtlas proprietary runtime";
  const main =
    `/*! See the Forest bundled runtime notices\n${notices}\n*/\n` +
    `const a="${worker.toString("base64")}",b="${wasm.toString("base64")}",c="${layout.toString("base64")}";\n`;
  const manifest = JSON.stringify({ id: "seetheforest-atlas", version }, null, 2) + "\n";
  const styles = ".stf-view { color-scheme: dark; }\n";
  const files = {
    "main.js": hash(Buffer.from(main)),
    "manifest.json": hash(Buffer.from(manifest)),
    "styles.css": hash(Buffer.from(styles)),
  };
  return {
    contents: { "main.js": main, "manifest.json": manifest, "styles.css": styles },
    integrity: {
      version,
      atlas: { version: atlas.version, sha256: atlas.sha256 },
      embeddedAssets,
      noticesSha256: hash(notices),
      files,
    },
  };
}

test("syncPluginVersion updates all four locked files atomically and flags stale README mentions", async () => {
  const dir = await createContractFixture();
  await assert.rejects(syncPluginVersion(dir, "v99.0.1"), /SemVer/);
  const result = await syncPluginVersion(dir, "99.0.1");
  assert.equal(result.version, "99.0.1");
  assert.equal(result.readmeWarnings.length, 1);
  const pkg = JSON.parse(await readFile(path.join(dir, "package.json"), "utf8"));
  const lock = JSON.parse(await readFile(path.join(dir, "package-lock.json"), "utf8"));
  const manifest = JSON.parse(await readFile(path.join(dir, "manifest.json"), "utf8"));
  const versions = JSON.parse(await readFile(path.join(dir, "versions.json"), "utf8"));
  assert.equal(pkg.version, "99.0.1");
  assert.equal(lock.version, "99.0.1");
  assert.equal(lock.packages[""].version, "99.0.1");
  assert.equal(manifest.version, "99.0.1");
  assert.equal(versions["99.0.1"], manifest.minAppVersion);
});

test("verifyReleaseReady enforces clean full CI receipts, HEAD match and 3-file release commands", async () => {
  const dir = await createContractFixture();
  const manifest = JSON.parse(await readFile(path.join(dir, "manifest.json"), "utf8"));
  const atlas = JSON.parse(await readFile(path.join(dir, "vendor/atlas.lock.json"), "utf8"));
  const runDir = path.join(dir, "artifacts/validation/ci/full-test");
  const distDir = path.join(runDir, "workspace/dist/seetheforest-atlas");
  const outDir = path.join(runDir, "workspace/outputs");
  await mkdir(distDir, { recursive: true });
  await mkdir(outDir, { recursive: true });

  const commit = "a".repeat(40);
  const { contents, integrity } = createSyntheticRuntimeFiles(manifest.version, atlas);
  for (const [name, text] of Object.entries(contents)) {
    await writeFile(path.join(distDir, name), text);
  }
  await writeFile(path.join(outDir, "package-integrity.json"), JSON.stringify(integrity, null, 2));

  const phases = [
    "contract", "snapshot", "atlas-preflight", "install", "lint", "typecheck",
    "test", "test:ci", "build", "verify:package", "verify:installed-runtime",
    "benchmark", "archive",
  ].map((name) => ({ name, status: "passed" }));

  const receipt = {
    mode: "full",
    status: "passed",
    source: { commit, dirty: false },
    atlas: {
      version: atlas.version,
      sha256: atlas.sha256,
      signatureVerified: true,
      hostApiVerified: true,
      sourceCommit: "b".repeat(40),
    },
    phases,
    packageIntegrity: integrity,
  };
  await writeFile(path.join(runDir, "receipt.json"), JSON.stringify(receipt, null, 2));

  const gitClean = (overrides = {}) => (args) => {
    const cmd = args.join(" ");
    if (cmd in overrides) {
      const val = overrides[cmd];
      if (val instanceof Error) throw val;
      return val;
    }
    if (cmd === "rev-parse HEAD") return commit;
    if (cmd === "status --porcelain") return "";
    if (cmd.startsWith("rev-parse --verify refs/tags/")) throw Error("no tag");
    throw Error("unexpected git command: " + cmd);
  };

  const ready = await verifyReleaseReady(dir, runDir, gitClean());
  assert.equal(ready.ready, true);
  assert.equal(ready.pluginVersion, manifest.version);
  assert.equal(ready.assets.length, 3);
  assert.doesNotMatch(ready.commands.release, /\.zip/i);
  assert.match(ready.commands.release, /main\.js/);
  assert.match(ready.commands.release, /manifest\.json/);
  assert.match(ready.commands.release, /styles\.css/);

  await assert.rejects(
    verifyReleaseReady(dir, runDir, gitClean({ "status --porcelain": " M src/main.ts" })),
    /uncommitted/,
  );
  await assert.rejects(
    verifyReleaseReady(dir, runDir, gitClean({ "rev-parse HEAD": "c".repeat(40) })),
    /differs from the commit/,
  );
  await assert.rejects(
    verifyReleaseReady(
      dir,
      runDir,
      gitClean({ [`rev-parse --verify refs/tags/${manifest.version}^{commit}`]: "d".repeat(40) }),
    ),
    /different commit/,
  );

  await writeFile(
    path.join(runDir, "receipt.json"),
    JSON.stringify({ ...receipt, source: { commit, dirty: true } }, null, 2),
  );
  await assert.rejects(verifyReleaseReady(dir, runDir, gitClean()), /dirty working tree/);
});

test("installToTestVault requires closed-vault confirmation, backs up old runtime files and preserves data.json", async () => {
  const dir = await createContractFixture();
  const manifest = JSON.parse(await readFile(path.join(dir, "manifest.json"), "utf8"));
  const atlas = JSON.parse(await readFile(path.join(dir, "vendor/atlas.lock.json"), "utf8"));
  const runDir = path.join(dir, "artifacts/validation/ci/full-install");
  const distDir = path.join(runDir, "workspace/dist/seetheforest-atlas");
  const outDir = path.join(runDir, "workspace/outputs");
  await mkdir(distDir, { recursive: true });
  await mkdir(outDir, { recursive: true });

  const { contents, integrity } = createSyntheticRuntimeFiles(manifest.version, atlas);
  for (const [name, text] of Object.entries(contents)) {
    await writeFile(path.join(distDir, name), text);
  }
  await writeFile(path.join(outDir, "package-integrity.json"), JSON.stringify(integrity, null, 2));
  const receiptPath = path.join(runDir, "receipt.json");
  await writeFile(
    receiptPath,
    JSON.stringify({
      mode: "full",
      status: "passed",
      atlas: { version: atlas.version, sha256: atlas.sha256, signatureVerified: true, hostApiVerified: true },
      phases: ["atlas-preflight", "build", "verify:package", "verify:installed-runtime", "archive"].map(
        (name) => ({ name, status: "passed" }),
      ),
      packageIntegrity: integrity,
    }),
  );

  const vaultDir = path.join(dir, "test-vaults/AtlasPlugin-Test");
  const pluginDir = path.join(vaultDir, ".obsidian/plugins/seetheforest-atlas");
  await mkdir(pluginDir, { recursive: true });
  await writeFile(path.join(pluginDir, "main.js"), "old-runtime");
  await writeFile(path.join(pluginDir, "data.json"), '{"settings":{"theme":"pine-ink"}}');
  await writeFile(path.join(vaultDir, "Note.md"), "# User note");

  await assert.rejects(
    installToTestVault(receiptPath, vaultDir, path.join(dir, "backups"), false),
    /--confirm-vault-closed/,
  );

  const installed = await installToTestVault(
    receiptPath,
    vaultDir,
    path.join(dir, "backups"),
    true,
  );
  assert.equal(installed.installed, true);
  assert.deepEqual(installed.backedUpFiles, ["main.js"]);
  assert.equal(await readFile(path.join(installed.backupDir, "main.js"), "utf8"), "old-runtime");
  assert.equal(
    await readFile(path.join(pluginDir, "data.json"), "utf8"),
    '{"settings":{"theme":"pine-ink"}}',
  );
  assert.equal(await readFile(path.join(vaultDir, "Note.md"), "utf8"), "# User note");
  assert.equal(await readFile(path.join(pluginDir, "main.js"), "utf8"), contents["main.js"]);
});
