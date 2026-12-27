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
  app.vault.getFiles = () => assert.fail("Cancelled jobs must not enumerate the vault");
  await assert.rejects(
    module.exports.readSnapshot(app, false, () => true),
    /snapshot-cancelled/,
  );
});

test("cache reuses only valid entries, drops bodies, re-resolves links and never publishes cancelled reads", async () => {
  const bundled = await build({
    entryPoints: [fileURLToPath(new URL("../src/vault-adapter.ts", import.meta.url))],
    bundle: true, write: false, platform: "node", format: "cjs", external: ["obsidian"],
  });
  const module = { exports: {} as any };
  new Function("require", "module", "exports", "window", bundled.outputFiles[0]!.text)(
    () => ({ getAllTags: () => [] }), module, module.exports, { setTimeout },
  );
  const file = (path: string) => ({ path, extension: "md", basename: path.slice(0,-3), stat:{mtime:1,size:1} });
  const files = [file("A.md"), file("B.md")];
  const cache = new Map();
  let reads = 0, metadata = 0, cancelled = false, fail = false;
  const app = {
    vault: { getFiles: () => files, cachedRead: async (f: typeof files[number]) => {
      reads++;
      if (fail) cancelled = true;
      return "body-" + f.stat.mtime;
    } },
    metadataCache: {
      getFileCache: () => { metadata++; return {}; },
      resolvedLinks: {} as Record<string, Record<string, number>>, unresolvedLinks: {},
    },
  };
  const snapshot = (text = true) => module.exports.readSnapshot(app, text, () => cancelled, cache);
  await snapshot();
  app.metadataCache.resolvedLinks = {"A.md":{"B.md":1}};
  const second = await snapshot();
  assert.equal(second.resolved["A.md"]["B.md"], 1);
  assert.deepEqual([metadata,reads],[2,2]);
  files[1]!.stat.mtime++;
  assert.equal((await snapshot()).files[1].text,"body-2");
  assert.deepEqual([metadata,reads],[3,3]);
  cache.delete("A.md"); // Same timestamp/size, explicit metadata invalidation.
  await snapshot();
  assert.deepEqual([metadata,reads],[4,4]);
  files.splice(1,1,file("C.md"));
  await snapshot();
  assert.equal(cache.has("B.md"),false);
  assert.deepEqual([metadata,reads],[5,5]);
  files[0]!.stat.mtime++;
  fail = true;
  await assert.rejects(snapshot(),/snapshot-cancelled/);
  assert.equal(cache.get("A.md").entry.text,"body-1");
  cancelled = fail = false;
  await snapshot(false);
  assert.ok([...cache.values()].every(v => v.entry.text === undefined));
  cache.clear();
  const fresh = await snapshot();
  assert.equal(fresh.files[0].text,"body-2");
  assert.equal(cache.size,2);
});
