import { test } from "node:test";
import assert from "node:assert/strict";
import { cardDetail, paintShare, pickHighlights } from "../src/share.ts";
import { avatarCrop, topicLabels, cardScale } from "../src/social-card.ts";
import { decodeAvatar } from "../src/social-editor.ts";

test("only real, spaced notes are selected and the original layout is left alone", () => {
  const points = Array.from({length: 10}, (_, i) => ({
    id: String(i), x: i * 108, y: 200, visualRadius: i + 1, score: 0,
  }));
  points[7]!.x = points[8]!.x - 5;
  const before = structuredClone(points);
  const picks = pickHighlights(points, id => id === "9" ? undefined : "Title " + id);
  assert.deepEqual(picks.map(p => p.title), ["Title 8", "Title 6", "Title 5", "Title 4", "Title 3"]);
  assert.deepEqual(points, before);
  assert.deepEqual(pickHighlights(points, () => undefined), []);
});

test("avatar crop never stretches a rectangular source and supports pan and zoom", () => {
  assert.deepEqual(avatarCrop(120, 80, {zoom: 1, x: .5, y: .5}), {x: 20, y: 0, size: 80});
  assert.deepEqual(avatarCrop(80, 120, {zoom: 2, x: 0, y: 1}), {x: 0, y: 80, size: 40});
  assert.deepEqual(topicLabels("  视觉， 软件、 AI, 额外 "), ["视觉", "软件", "AI"]);
  assert.deepEqual(topicLabels(""), []);
});

test("avatar loader rejects disguised SVG and oversize files before decoding", async () => {
  await assert.rejects(decodeAvatar(new File(["<svg/>"], "avatar.png", {type:"image/png"}), {} as Window), /PNG/);
  await assert.rejects(decodeAvatar({size: 11 * 1024 * 1024} as File, {} as Window), /10 MB/);
});

test("a star at the edge prevents the social card from zooming in", () => {
  const data = new Uint8ClampedArray(100 * 70 * 4);
  const surface = { width: 100, height: 70, getContext: () => ({getImageData: () => ({data})}) } as unknown as HTMLCanvasElement;
  data[(35 * 100 + 45) * 4] = 180;
  assert.equal(cardScale(surface), 1.3);
  data[2] = 42;
  assert.equal(cardScale(surface), 1);
});

test("the annual snapshot uses local date and current scope, with no automatic attribution", () => {
  const today = new Date(2026, 0, 2, 0, 5);
  const source = { nodes: 51, edges: 39 };
  const card = { title: "", signature: "署名", counts: false, date: false };
  assert.equal(cardDetail(source, card, today), "");
  assert.equal(cardDetail(source, { ...card, counts: true, date: true }, today),
    "2026.01.02   /   51 nodes   /   39 links");
  const text: string[] = [];
  const canvas = { getContext: () => ({
    fillRect() {}, drawImage() {}, fillText(value: string) { text.push(value); },
  }) } as unknown as HTMLCanvasElement;
  paintShare(canvas, canvas, undefined, "hidden");
  assert.deepEqual(text, []);
  paintShare(canvas, canvas, card, "2026.01.02");
  assert.deepEqual(text, ["My knowledge graph", "2026.01.02", "署名"]);
});
