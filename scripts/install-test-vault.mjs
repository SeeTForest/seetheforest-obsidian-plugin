// Safely updates the three verified runtime files in the fixed local test Vault.
// Requires explicit confirmation that the Vault is closed or the plugin disabled,
// backs up existing runtime files, and preserves data.json and all user notes.
import assert from "node:assert/strict";
import { copyFile, mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { COMMUNITY_FILES } from "./package-validation.mjs";
import { checkTestVault } from "./verify-test-vault.mjs";

export async function installToTestVault(receiptPath, vaultDirectory, backupRoot, confirmedClosed) {
  if (!confirmedClosed) {
    throw Error(
      "Close the test Vault (or disable See the Forest Atlas) first, then pass --confirm-vault-closed",
    );
  }
  const resolvedReceipt = path.resolve(receiptPath);
  // Pre-validate the full CI receipt and its three isolated runtime files before any write.
  const precheck = await checkTestVault(resolvedReceipt, vaultDirectory);
  const sourceDist = path.join(path.dirname(resolvedReceipt), "workspace/dist/seetheforest-atlas");
  const pluginDir = path.join(vaultDirectory, ".obsidian/plugins/seetheforest-atlas");
  await mkdir(pluginDir, { recursive: true });

  const stamp = new Date().toISOString().replaceAll(":", "-").replace(/\.\d+Z$/, "Z");
  const backupDir = path.join(backupRoot, `vault-backup-${stamp}`);
  const backedUp = [];
  for (const name of COMMUNITY_FILES) {
    const existing = path.join(pluginDir, name);
    try {
      await stat(existing);
      await mkdir(backupDir, { recursive: true });
      await copyFile(existing, path.join(backupDir, name));
      backedUp.push(name);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }

  for (const name of COMMUNITY_FILES) {
    await copyFile(path.join(sourceDist, name), path.join(pluginDir, name));
  }

  const verified = await checkTestVault(resolvedReceipt, vaultDirectory);
  assert.equal(verified.matches, true, "Post-install byte verification failed");
  return {
    installed: true,
    pluginVersion: verified.pluginVersion,
    atlas: verified.atlas,
    previouslyMatched: precheck.matches,
    backedUpFiles: backedUp,
    backupDir: backedUp.length ? backupDir : null,
    files: verified.files,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    const confirmed = args.includes("--confirm-vault-closed");
    const positional = args.filter((arg) => arg !== "--confirm-vault-closed");
    if (positional.length !== 1) {
      throw Error(
        "Usage: npm run install:test-vault -- <artifacts/validation/ci/full-XXXXXX/receipt.json> --confirm-vault-closed",
      );
    }
    const root = fileURLToPath(new URL("../", import.meta.url));
    const result = await installToTestVault(
      path.resolve(root, positional[0]),
      path.join(root, "test-vaults/AtlasPlugin-Test"),
      path.join(root, "artifacts/validation/vault-installs"),
      confirmed,
    );
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
