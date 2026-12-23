import type { App } from "obsidian";
import type { NetworkData, NetworkLayoutPoint } from "@seetheforest/atlas";
import { sha256 } from "../vendor/atlas.lock.json";

const slot = "seetheforest-atlas:global-layout";
const limit = 512 * 1024;
type Storage = Pick<App, "loadLocalStorage" | "saveLocalStorage">;

async function digest(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, "0")).join("");
}

// Persist only positional indices and exact numeric/boolean values, never IDs
// (unresolved IDs may contain a path), titles, groups, links or note content.
function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function unpack(graph: NetworkData, payload: string): NetworkLayoutPoint[] | undefined {
  const rows: unknown = JSON.parse(payload);
  if (!Array.isArray(rows) || rows.length !== graph.nodes.length) return;
  const seen = new Set<number>();
  const result: NetworkLayoutPoint[] = [];
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 9) return;
    const [i, x, y, visualRadius, collisionRadius, hitRadius, score, labelVisible, layer] = row as unknown[];
    if (!finite(i) || !Number.isInteger(i) || !graph.nodes[i] || seen.has(i) ||
        !finite(x) || !finite(y) || !finite(visualRadius) || !finite(collisionRadius) ||
        !finite(hitRadius) || !finite(score) ||
        typeof labelVisible !== "boolean" || (layer !== 0 && layer !== 1)) return;
    seen.add(i);
    result.push({
      id: graph.nodes[i].id, x, y, visualRadius, collisionRadius, hitRadius, score,
      labelVisible, forestLayer: layer === 1 ? "canopy" : "understory",
    });
  }
  return result;
}

export class LayoutCache {
  private generation = 0;
  private latestRequest?: Promise<string>;
  constructor(private app: Storage) {}

  clear(): boolean {
    this.generation++;
    this.latestRequest = undefined;
    try {
      this.app.saveLocalStorage(slot, null);
      return true;
    } catch { return false; }
  }

  // A cache miss or unavailable storage always falls back to the signed Worker.
  async lookup(graph: NetworkData, key: string) {
    // Concurrent readers of the same key can all hit. A clear invalidates
    // every pending lookup, while a different graph only supersedes writes.
    const generation = this.generation;
    const request = digest("v1:" + sha256 + ":" + key);
    this.latestRequest = request;
    try {
      const id = await request;
      if (generation !== this.generation) return;
      const saved: unknown = this.app.loadLocalStorage(slot);
      if (typeof saved === "string" && saved.length <= limit && saved.startsWith(id)) {
        const payload = saved.slice(128);
        if (await digest(id + payload) === saved.slice(64, 128)) {
          const seed = unpack(graph, payload);
          if (seed && generation === this.generation) return { seed };
        }
      }
      return {
        save: async (seed: NetworkLayoutPoint[]) => {
          try {
            if (generation !== this.generation) return;
            const indices = new Map(graph.nodes.map((node, i) => [node.id, i]));
            const payload = JSON.stringify(seed.map(p => [
              indices.get(p.id), p.x, p.y, p.visualRadius, p.collisionRadius,
              p.hitRadius, p.score, p.labelVisible, p.forestLayer === "canopy" ? 1 : 0,
            ]));
            if (payload.length + 128 > limit) return;
            const checksum = await digest(id + payload);
            if (generation === this.generation && this.latestRequest === request)
              this.app.saveLocalStorage(slot, id + checksum + payload);
          } catch { /* Storage quota and permissions never block the graph. */ }
        },
      };
    } catch { return; }
  }
}
