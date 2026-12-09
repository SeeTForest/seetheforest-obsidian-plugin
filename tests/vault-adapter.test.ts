import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

test("native snapshot uses resolved identities once, preserves local notes and reads bodies only for text search", async () => {
  const bundled = await build({
    entryPoints: [
      fileURLToPath(new URL("../src/vault-adapter.ts", import.meta.url)),
    ],
    bundle: true,
    write: false,
    platform: "node",
    format: "cjs",
    external: ["obsidian"],
  });
  const module = { exports: {} as any };
  new Function(
    "require",
    "module",
    "exports",
    "window",
    bundled.outputFiles[0]!.text,
  )(() => ({ getAllTags: () => ["#原生标签"] }), module, module.exports, {
    setTimeout,
  });
  let reads = 0;
  const file = { path: "原生/笔记.md", basename: "笔记", extension: "md" };
  const metadataCache = {
    getFileCache: () => ({ frontmatter: { publish: false, graph: false } }),
    getFirstLinkpathDest: () => {
      throw Error("Do not resolve the already resolved links a second time");
    },
    resolvedLinks: { [file.path]: { "其他/同名.md": 3 } },
    unresolvedLinks: { [file.path]: { "../尚未存在#段落": 1 } },
  };
  const app = {
    vault: {
      getFiles: () => [file],
      cachedRead: async () => {
        reads++;
        return "原生正文";
      },
    },
    metadataCache,
  };
  const snapshot = await module.exports.readSnapshot(app, false, () => false);
  assert.deepEqual(snapshot.resolved, metadataCache.resolvedLinks);
  assert.notEqual(snapshot.resolved, metadataCache.resolvedLinks);
  assert.deepEqual(snapshot.unresolved, metadataCache.unresolvedLinks);
  assert.equal(snapshot.files[0].properties.publish, false);
  assert.equal(snapshot.files[0].properties.graph, false);
  assert.equal(snapshot.files[0].text, undefined);
  assert.equal(reads, 0);
  assert.equal(
    (await module.exports.readSnapshot(app, true, () => false)).files[0].text,
    "原生正文",
  );
  assert.equal(reads, 1);
  await assert.rejects(
    module.exports.readSnapshot(app, false, () => true),
    /snapshot-cancelled/,
  );
});
