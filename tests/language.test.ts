import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { graphCounts, setLanguage, t } from "../src/i18n";
import { buildGraph, Identities } from "../src/graph";
import { normalizeSettings } from "../src/settings";

test("English controls in the directory match the default plugin labels", async () => {
  const readme = await readFile(new URL("../README.md", import.meta.url), "utf8");
  assert.doesNotMatch(readme, /\p{Script=Han}/u);
  assert.equal(normalizeSettings({ language: "unknown" }).language, "en");
  assert.equal(graphCounts(1, 0), "1 node · 0 links");
  for (const label of [
    "Share graph", "Profile card", "Add photo", "Show key note titles", "Review titles",
    "Copy image", "Copy demo link", "Save PNG", "Show links", "Show Atlas credit", "Filters & notes",
    "Open note", "Black Hole", "Urchin", "Restore stars", "Explore", "Enable sound",
    "Play muted", "Record 8s", "Save clip", "Clear graph cache", "Plugin language", "Graph theme",
    "Follow light/dark", "Match Obsidian theme", "Mist paper",
  ] as const) {
    assert.ok(readme.includes(label), label);
    assert.equal(t(label), label);
  }
});

test("changing interface language preserves vault labels, graph IDs, groups and links", (ctx) => {
  ctx.after(() => setLanguage("en"));
  const ids = new Identities({}, () => "a");
  const snapshot = {
    files: [{ path: "研究.md", title: "研究", markdown: true, tags: ["#科学"], properties: {} }],
    resolved: {}, unresolved: { "研究.md": { "读书计划": 1 } },
  };
  const en = buildGraph(snapshot, ids).graph;
  assert.equal(en.nodes[0]!.accessibilityLabel, "研究, Uncategorized, 2 links");
  setLanguage("zh");
  const zh = buildGraph(snapshot, ids).graph;
  assert.equal(zh.nodes[0]!.accessibilityLabel, "研究，未分类，2 条关系");
  assert.equal(graphCounts(1, 0), "1 个节点 · 0 条关系");
  assert.equal(t("Profile card"), "社交名片");
  assert.deepEqual(zh.edges, en.edges);
  const geometry = (graph: typeof en) =>
    graph.nodes.map(({ id, label, group, incomingCount, outgoingCount }) =>
      ({ id, label, group, incomingCount, outgoingCount }));
  assert.deepEqual(geometry(zh), geometry(en));
});
