import { test } from "node:test";
import assert from "node:assert/strict";
import { cardDetail, paintShare } from "../src/share.ts";

test("the annual snapshot uses local date and current scope, with no automatic attribution", () => {
  const today = new Date(2026, 0, 2, 0, 5);
  const source = { nodes: 51, edges: 39 };
  const card = { title: "", signature: "署名", counts: false, date: false };
  assert.equal(cardDetail(source, card, today), "");
  assert.equal(cardDetail(source, { ...card, counts: true, date: true }, today),
    "2026.01.02   /   51 个节点   /   39 条关系");
  const text: string[] = [];
  const canvas = { getContext: () => ({
    fillRect() {}, drawImage() {}, fillText(value: string) { text.push(value); },
  }) } as unknown as HTMLCanvasElement;
  paintShare(canvas, canvas, undefined, "hidden");
  assert.deepEqual(text, []);
  paintShare(canvas, canvas, card, "2026.01.02");
  assert.deepEqual(text, ["我的知识星图", "2026.01.02", "署名"]);
});
