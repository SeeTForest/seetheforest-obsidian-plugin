import { t, isChinese, linkCount } from "./i18n";
import type {
  NetworkData,
  NetworkNode,
  NetworkEdge,
} from "@seetheforest/atlas";
// Atlas owns the shared contract; Obsidian owns ingestion and host metadata.
export type { NetworkData, NetworkNode } from "@seetheforest/atlas";
export interface VaultEntry {
  path: string;
  title: string;
  markdown: boolean;
  tags: string[];
  properties: Record<string, unknown>;
  text?: string;
}
export interface Snapshot {
  files: VaultEntry[];
  resolved: Record<string, Record<string, number>>;
  unresolved: Record<string, Record<string, number>>;
}
export type Target =
  | { kind: "file"; path: string }
  | { kind: "unresolved"; link: string; source: string }
  | { kind: "tag"; tag: string };
export interface IndexedGraph {
  graph: NetworkData;
  targets: Map<string, Target>;
  entries: Map<string, VaultEntry>;
  occurrences: Map<string, number>;
}

export class Identities {
  revision = 0;
  readonly paths: Record<string, string> = Object.create(null) as Record<
    string,
    string
  >;
  constructor(
    saved: unknown = {},
    private makeId: () => string = () => crypto.randomUUID(),
  ) {
    const used = new Set<string>();
    if (saved && typeof saved === "object")
      for (const [path, id] of Object.entries(saved)) {
        if (
          typeof id === "string" &&
          /^note:[a-zA-Z0-9-]+$/.test(id) &&
          !used.has(id)
        ) {
          this.paths[path] = id;
          used.add(id);
        }
      }
  }
  get(path: string): string {
    if (!this.paths[path]) {
      this.paths[path] = `note:${this.makeId()}`;
      this.revision++;
    }
    return this.paths[path];
  }
  rename(oldPath: string, newPath: string): void {
    for (const path of Object.keys(this.paths))
      if (path === oldPath || path.startsWith(`${oldPath}/`)) {
        const id = this.paths[path]!;
        delete this.paths[path];
        this.revision++;
        this.paths[newPath + path.slice(oldPath.length)] = id;
      }
  }
  remove(path: string): void {
    for (const key of Object.keys(this.paths))
      if (key === path || key.startsWith(`${path}/`)) {
        delete this.paths[key];
        this.revision++;
      }
  }
  reconcile(paths: Set<string>): void {
    for (const path of Object.keys(this.paths))
      if (!paths.has(path)) {
        delete this.paths[path];
        this.revision++;
      }
  }
}

export function buildGraph(snapshot: Snapshot, ids: Identities): IndexedGraph {
  const targets = new Map<string, Target>();
  const entries = new Map<string, VaultEntry>();
  const occurrences = new Map<string, number>();
  const nodes = new Map<string, NetworkNode>();
  const edgeMap = new Map<string, NetworkEdge>();
  const byPath = new Map(snapshot.files.map((file) => [file.path, file]));
  ids.reconcile(new Set(byPath.keys()));
  for (const file of snapshot.files) {
    const id = ids.get(file.path);
    targets.set(id, { kind: "file", path: file.path });
    entries.set(id, file);
    const parts = file.path.split("/");
    const isMoc = file.properties.type === "moc";
    nodes.set(
      id,
      node(id, file.title, {
        group:
          typeof file.properties.domain === "string" &&
          file.properties.domain.trim()
            ? file.properties.domain
            : parts.length > 1
              ? parts[0]!
              : "未分类",
        groups: parts.slice(1, -1),
        role: isMoc ? "hub" : "regular",
        prominent: file.properties.featured === true,
      }),
    );
  }
  function addEdge(source: string, target: string, count: number) {
    const id = JSON.stringify([source, target]);
    edgeMap.set(id, { id, source, target });
    occurrences.set(id, (occurrences.get(id) ?? 0) + count);
  }
  for (const file of snapshot.files) {
    if (!file.markdown) continue;
    const source = ids.get(file.path);
    for (const [path, count] of Object.entries(
      snapshot.resolved[file.path] ?? {},
    )) {
      if (byPath.has(path) && count > 0) addEdge(source, ids.get(path), count);
    }
    for (const [link, count] of Object.entries(
      snapshot.unresolved[file.path] ?? {},
    )) {
      if (count <= 0) continue;
      // Source context is essential: two relative unresolved targets may differ.
      const id = `missing:${JSON.stringify([source, link])}`;
      targets.set(id, { kind: "unresolved", source: file.path, link });
      nodes.set(id, node(id, link, { group: "未解析链接" }));
      addEdge(source, id, count);
    }
    for (const tag of new Set(file.tags)) {
      const id = `tag:${tag}`;
      targets.set(id, { kind: "tag", tag });
      nodes.set(id, node(id, tag, { group: "标签" }));
      addEdge(source, id, 1);
    }
  }
  const graph: NetworkData = {
    nodes: [...nodes.values()],
    edges: [...edgeMap.values()],
  };
  countRelations(graph);
  return { graph, targets, entries, occurrences };
}

function node(
  id: string,
  title: string,
  extra: Partial<NetworkNode> = {},
): NetworkNode {
  return {
    id,
    label: title,
    group: "未分类",
    role: "regular",
    prominent: false,
    incomingCount: 0,
    outgoingCount: 0,
    ...extra,
  };
}

// Keep layout and palette keys stable. Localize only the built-in group captions.
export function groupLabel(group = "") {
  switch (group) {
    case "未分类": return t("Uncategorized");
    case "未解析链接": return t("Unresolved links");
    case "标签": return t("Tags");
    default: return group.replace(/^\d+-/u, "");
  }
}

function countRelations(graph: NetworkData): void {
  const incoming = new Map<string, Set<string>>(),
    outgoing = new Map<string, Set<string>>();
  for (const edge of graph.edges) {
    if (!incoming.has(edge.target)) incoming.set(edge.target, new Set());
    if (!outgoing.has(edge.source)) outgoing.set(edge.source, new Set());
    incoming.get(edge.target)!.add(edge.source);
    outgoing.get(edge.source)!.add(edge.target);
  }
  for (const n of graph.nodes) {
    n.incomingCount = incoming.get(n.id)?.size ?? 0;
    n.outgoingCount = outgoing.get(n.id)?.size ?? 0;
    n.accessibilityLabel = [n.label, groupLabel(n.group), linkCount(n.incomingCount + n.outgoingCount)]
      .filter(Boolean).join(isChinese() ? "，" : ", ");
  }
}

export interface FilterOptions {
  tags: boolean;
  attachments: boolean;
  existingOnly: boolean;
  orphans: boolean;
  depth: number;
  direction: "both" | "incoming" | "outgoing";
}
export function projectGraph(
  index: IndexedGraph,
  options: FilterOptions,
  matches: (entry: VaultEntry) => boolean,
  centerId?: string,
): NetworkData {
  let nodes = index.graph.nodes.filter((n) => {
    const target = index.targets.get(n.id)!;
    if (target.kind === "tag") return options.tags;
    if (target.kind === "unresolved") return !options.existingOnly;
    const entry = index.entries.get(n.id)!;
    return (entry.markdown || options.attachments) && matches(entry);
  });
  let allowed = new Set(nodes.map((n) => n.id));
  let edges = index.graph.edges.filter(
    (e) => allowed.has(e.source) && allowed.has(e.target),
  );
  if (centerId !== undefined) {
    const adjacent = new Map<string, Set<string>>();
    const add = (a: string, b: string) => {
      if (!adjacent.has(a)) adjacent.set(a, new Set());
      adjacent.get(a)!.add(b);
    };
    for (const e of edges) {
      if (options.direction !== "incoming") add(e.source, e.target);
      if (options.direction !== "outgoing") add(e.target, e.source);
    }
    const found = new Set(allowed.has(centerId) ? [centerId] : []);
    let frontier = [...found];
    for (let depth = 0; depth < options.depth && frontier.length; depth++) {
      const next: string[] = [];
      for (const id of frontier)
        for (const neighbor of adjacent.get(id) ?? [])
          if (!found.has(neighbor)) {
            found.add(neighbor);
            next.push(neighbor);
          }
      frontier = next;
    }
    allowed = found;
    nodes = nodes.filter((n) => allowed.has(n.id));
    edges = edges.filter((e) => allowed.has(e.source) && allowed.has(e.target));
  }
  if (!options.orphans) {
    const linked = new Set(edges.flatMap((e) => [e.source, e.target]));
    nodes = nodes.filter((n) => linked.has(n.id));
  }
  const graph: NetworkData = {
    nodes: nodes.map((n) => ({ ...n })),
    edges,
  };
  countRelations(graph);
  return graph;
}
