import { t, nodeCount, linkCount } from "./i18n";
export type Create = <K extends keyof HTMLElementTagNameMap>(tag: K) => HTMLElementTagNameMap[K];
export interface Card {
  title: string;
  signature: string;
  counts: boolean;
  date: boolean;
}
export interface ShareSource {
  nodes: number;
  edges: number;
  edgesVisible: boolean;
  highlights(): NoteHighlight[];
  mount(stage: HTMLElement, showEdges: boolean): () => void;
}

export interface NoteHighlight {
  title: string;
  x: number;
  y: number;
}

// Pick prominent notes from the same Atlas snapshot used to render the PNG.
// Keep room for legible captions even in a densely clustered graph.
export function pickHighlights(
  points: readonly { id: string; visualRadius: number; score: number; x: number; y: number }[],
  noteTitle: (id: string) => string | undefined,
) {
  const result: NoteHighlight[] = [];
  for (const point of [...points].sort((a, b) => b.visualRadius - a.visualRadius || b.score - a.score)) {
    const title = noteTitle(point.id)?.trim();
    if (!title || result.some(p => Math.hypot(p.x - point.x, p.y - point.y) < 105)) continue;
    result.push({ title, x: point.x, y: point.y });
    if (result.length === 5) break;
  }
  return result;
}

export function cardDetail(source: Pick<ShareSource, "nodes" | "edges">, card: Card, today: Date) {
  const items = [];
  if (card.date) items.push([today.getFullYear(), today.getMonth() + 1, today.getDate()]
    .map(n => String(n).padStart(2, "0")).join("."));
  if (card.counts) items.push(nodeCount(source.nodes), linkCount(source.edges));
  return items.join("   /   ");
}

export function paintShare(
  image: HTMLCanvasElement, surface: HTMLCanvasElement,
  card: Card | undefined, detail: string,
) {
  image.width = 1500;
  image.height = card ? 1240 : 1050;
  const ctx = image.getContext("2d")!;
  ctx.fillStyle = "#090d12";
  ctx.fillRect(0, 0, image.width, image.height);
  ctx.drawImage(surface, 0, 0, 1500, 1050);
  if (!card) return;
  const gold = "#e0c589";
  const font = '"Microsoft YaHei", "PingFang SC", sans-serif';
  ctx.fillStyle = "#273341";
  ctx.fillRect(72, 1050, 1356, 2);
  ctx.fillStyle = gold;
  ctx.fillRect(72, 1050, 72, 2);
  ctx.fillStyle = "#e2e7ea";
  ctx.font = "600 44px " + font;
  ctx.fillText(card.title.trim() || t("My knowledge graph"), 72, detail ? 1135 : 1160, 870);
  ctx.font = "29px " + font;
  ctx.fillStyle = "#a9bdcd";
  ctx.fillText(detail, 72, 1190, 830);
  ctx.textAlign = "right";
  ctx.fillStyle = gold;
  ctx.fillText(card.signature.trim(), 1428, detail ? 1190 : 1158, 450);
}
