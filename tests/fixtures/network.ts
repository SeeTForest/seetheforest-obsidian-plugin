import { buildGraph, projectGraph, Identities } from "../../src/graph";

/** Synthetic, stable IDs: usable by browser checks without opening any Vault. */
export function networkFixture() {
  const files = Array.from({ length: 50 }, (_, i) => ({
    path: ["10-工程", "01-AI", "笔记", "30-健康"][i % 4] + "/" + i + ".md",
    title: "节点 " + i,
    markdown: true,
    tags: [],
    properties: { type: i % 13 === 0 ? "moc" : "note", featured: i === 7 },
  }));
  const resolved: Record<string, Record<string, number>> = {};
  for (let i = 1; i < files.length; i++)
    resolved[files[i]!.path] = { [files[Math.floor((i - 1) / 3)]!.path]: 1 };
  let sequence = 0;
  return projectGraph(
    buildGraph(
      { files, resolved, unresolved: {} },
      new Identities({}, () => String(++sequence)),
    ),
    {
      tags: false,
      attachments: false,
      existingOnly: true,
      orphans: true,
      depth: 1,
      direction: "both",
    },
    () => true,
  );
}
