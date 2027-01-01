// Synchronizes the plugin version across all four contract-locked JSON files.
// Never creates Git commits, tags, or releases automatically.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkContract } from "./ci-contract.mjs";

export async function syncPluginVersion(root, nextVersion, minAppOverride) {
  if (!/^\d+\.\d+\.\d+$/.test(nextVersion ?? "")) {
    throw Error("Expected exact SemVer x.y.z (for example: 2.3.0)");
  }
  const readJson = async (name) =>
    JSON.parse(await readFile(path.join(root, name), "utf8"));
  const [pkg, lock, manifest, versions] = await Promise.all(
    ["package.json", "package-lock.json", "manifest.json", "versions.json"].map(readJson),
  );
  const previousVersion = manifest.version;
  const minAppVersion = minAppOverride ?? manifest.minAppVersion;
  if (!/^\d+\.\d+\.\d+$/.test(minAppVersion ?? "")) {
    throw Error("Invalid minAppVersion; expected x.y.z");
  }

  manifest.version = nextVersion;
  manifest.minAppVersion = minAppVersion;
  pkg.version = nextVersion;
  lock.version = nextVersion;
  assert.ok(lock.packages?.[""], "package-lock.json is missing root package entry");
  lock.packages[""].version = nextVersion;
  versions[nextVersion] = minAppVersion;

  const writeJson = (name, data) =>
    writeFile(path.join(root, name), JSON.stringify(data, null, 2) + "\n");
  await Promise.all([
    writeJson("manifest.json", manifest),
    writeJson("package.json", pkg),
    writeJson("package-lock.json", lock),
    writeJson("versions.json", versions),
  ]);
  await checkContract(root);

  const readmeWarnings = [];
  for (const docName of ["README.md", "README.zh-CN.md"]) {
    try {
      const content = await readFile(path.join(root, docName), "utf8");
      if (previousVersion !== nextVersion && content.includes(previousVersion)) {
        readmeWarnings.push(`${docName} still mentions ${previousVersion}`);
      }
    } catch {
      // Optional localized documentation in synthetic test fixtures.
    }
  }

  return {
    previousVersion,
    version: nextVersion,
    minAppVersion,
    updatedFiles: ["manifest.json", "package.json", "package-lock.json", "versions.json"],
    readmeWarnings,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [, , nextVersion, minAppOverride] = process.argv;
    if (!nextVersion || process.argv.length > 4) {
      throw Error("Usage: npm run version:sync -- <x.y.z> [minAppVersion]");
    }
    const root = fileURLToPath(new URL("../", import.meta.url));
    const result = await syncPluginVersion(root, nextVersion, minAppOverride);
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
