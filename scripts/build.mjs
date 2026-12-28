import { build } from "esbuild";
import {
  mkdir,
  readFile,
  writeFile,
  readdir,
} from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { verifyAtlas, verifyHostApi, hash } from "./atlas-verification.mjs";
import { runtimeNotices } from "./runtime-notices.mjs";
import { inspectReviewPackage } from "./verify-review-inputs.mjs";
import { normalizeBuildText } from "./build-text.mjs";
import { COMMUNITY_FILES, embeddedAssetBytes } from "./package-validation.mjs";
const root = fileURLToPath(new URL("../", import.meta.url));
const lock = JSON.parse(
  await readFile(path.join(root, "vendor/atlas.lock.json"), "utf8"),
);
const verified = await verifyAtlas(
  ...["atlas.tgz", "atlas.sig", "atlas-public.pem"].map((name) =>
    path.join(root, "vendor", name),
  ),
  lock,
);
verifyHostApi(verified);
inspectReviewPackage(verified);
// This host-only readiness observer is deliberately pinned, not a public Atlas API.
// Fail a future dependency upgrade if its signal disappears; never hide loading
// just because render() returned or a guessed timeout elapsed.
if (!verified.read("solid.js").toString().includes("data-physics-ready"))
  throw Error("Atlas readiness signal missing; review the plugin readiness adapter before upgrading");
// Text visibility is scoped host CSS, not an Atlas runtime/physics modification.
// Reject upgrades which remove the pinned text layers instead of silently failing.
for (const layer of ["pixi-graph__labels", "pixi-graph__label", "pixi-graph__annotation"]) {
  if (!verified.read("solid.js").toString().includes(layer))
    throw Error("Atlas text layer missing; review the plugin title visibility adapter before upgrading");
}
// Check that bundling consumes exactly the independently verified package.
for (const [name, digest] of Object.entries(verified.protection.files)) {
  if (
    hash(
      await readFile(path.join(root, "node_modules/@seetheforest/atlas", name)),
    ) !== digest
  )
    throw Error("Installed Atlas differs from verified release");
}
const dist = path.join(root, "dist/seetheforest-atlas");
await mkdir(dist, { recursive: true });
// Do not delete an older multi-file output or accept stale resources silently.
const existing = await readdir(dist);
if (existing.some((name) => !COMMUNITY_FILES.includes(name)))
  throw Error(
    "Old or unexpected output files; use a fresh isolated build directory",
  );
const assets = Object.keys(verified.protection.files).filter((name) =>
  name.startsWith("assets/"),
);
const worker = assets.filter((name) => name.endsWith(".js"));
const wasm = assets.filter((name) => name.endsWith(".wasm"));
if (worker.length !== 1 || wasm.length !== 1)
  throw Error(
    "Runtime asset contract requires exactly one Worker and one Wasm",
  );
const layoutBuild = await build({
  metafile: true,
  absWorkingDir: root,
  entryPoints: ["src/layout.worker.ts"],
  write: false,
  bundle: true,
  platform: "browser",
  format: "iife",
  target: "es2022",
  conditions: ["browser"],
  sourcemap: false,
  minify: true,
  legalComments: "none",
});
const embeddedBytes = {
  worker: verified.read(worker[0]),
  wasm: verified.read(wasm[0]),
  layout: Buffer.from(layoutBuild.outputFiles[0].contents),
};
const embeddedAssets = Object.fromEntries(
  Object.entries(embeddedBytes).map(([role, bytes]) => [
    role,
    {
      bytes: bytes.length,
      sha256: hash(bytes),
    },
  ]),
);
const mainBuild = await build({
  metafile: true,
  absWorkingDir: root,
  entryPoints: ["src/main.ts"],
  write: false,
  bundle: true,
  platform: "browser",
  format: "cjs",
  target: "es2022",
  conditions: ["browser"],
  external: ["obsidian"],
  sourcemap: false,
  minify: true,
  legalComments: "none",
  define: {
    __CARD_LOGO__: JSON.stringify(await readFile(path.join(root, "src/seetheforest-logo.png"), "base64")),
    __ATLAS_ASSETS__: JSON.stringify(
      Object.fromEntries(
        Object.entries(embeddedBytes).map(([role, bytes]) => [
          role,
          bytes.toString("base64"),
        ]),
      ),
    ),
  },
  loader: { ".css": "empty" },
});
const notices = normalizeBuildText(
  "Plugin integration: seetheforest-obsidian-plugin\n" +
  (await readFile(path.join(root, "LICENSE"), "utf8")) +
  "\n\nLicense scope:\n" +
  (await readFile(path.join(root, "LICENSE-SCOPE.txt"), "utf8")) +
  "\n\nAtlas plugin distribution permission:\n" +
  (await readFile(path.join(root, "ATLAS-RUNTIME-PERMISSION.txt"), "utf8")) +
  "\n\nAtlas proprietary component:\n" +
  verified.read("LICENSE").toString() +
  "\n\n" +
  (await runtimeNotices(root, [layoutBuild.metafile, mainBuild.metafile])),
);
if (notices.includes("*/"))
  throw Error("License notice cannot be safely included in the bundle banner");
const main =
  `/*! See the Forest bundled runtime notices\n${notices}\n*/\n` +
  mainBuild.outputFiles[0].text;
// Verify all three payloads survived bundling byte-for-byte before writing.
embeddedAssetBytes(main, embeddedAssets);
await writeFile(path.join(dist, "main.js"), main);
await writeFile(
  path.join(dist, "manifest.json"),
  normalizeBuildText(await readFile(path.join(root, "manifest.json"), "utf8")),
);
await writeFile(
  path.join(dist, "styles.css"),
  verified.read("styles.css").toString() +
    "\n" +
    normalizeBuildText(await readFile(path.join(root, "styles.css"), "utf8")),
);
const files = COMMUNITY_FILES;
// An existing output is never silently accepted if it has extra files.
const actual = (await readdir(dist, { recursive: true, withFileTypes: true }))
  .filter((x) => x.isFile())
  .map((x) =>
    path.relative(dist, path.join(x.parentPath, x.name)).replaceAll("\\", "/"),
  );
if (actual.some((name) => !files.includes(name)))
  throw Error(
    "Unexpected file in package directory; inspect output before packaging",
  );
await mkdir(path.join(root, "outputs"), { recursive: true });
await writeFile(
  path.join(root, "outputs/package-integrity.json"),
  JSON.stringify(
    {
      version: JSON.parse(
        await readFile(path.join(root, "manifest.json"), "utf8"),
      ).version,
      atlas: { version: lock.version, sha256: lock.sha256 },
      embeddedAssets,
      noticesSha256: hash(notices),
      files: Object.fromEntries(
        await Promise.all(
          files.map(async (name) => [
            name,
            hash(await readFile(path.join(dist, name))),
          ]),
        ),
      ),
    },
    null,
    2,
  ),
);
console.log(
  "Built dist/seetheforest-atlas. Run verify:package before installation.",
);
