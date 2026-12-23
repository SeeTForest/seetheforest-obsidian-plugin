import { test } from "node:test";
import assert from "node:assert/strict";
import { LayoutCache } from "../src/layout-cache.ts";
import type { NetworkLayoutPoint } from "@seetheforest/atlas";

const graph = { nodes: [{ id: "note:abc", label: "secret" },
  { id: "missing:private/path", label: "hidden" }], edges: [] };
const key = JSON.stringify(graph);
const seed: NetworkLayoutPoint[] = graph.nodes.map<NetworkLayoutPoint>(({ id }, i) => ({
  id, x: i + Math.PI, y: -1.2, visualRadius: 2, collisionRadius: 3, hitRadius: 12,
  score: 4, labelVisible: i === 0, forestLayer: i === 1 ? "canopy" : "understory",
})).reverse();
function fixture() {
  const app = {
    value: null as unknown,
    loadLocalStorage() { return this.value; },
    saveLocalStorage(_name: string, value: unknown) { this.value = value; },
  };
  return { app, cache: new LayoutCache(app) };
}

test("a new runtime restores exact point order and precision with no titles, IDs or paths on disk", async () => {
  const { app, cache } = fixture();
  await (await cache.lookup(graph, key))!.save!(seed);
  assert.doesNotMatch(String(app.value), /secret|note:|private|hidden|missing/);
  const restored = await new LayoutCache(app).lookup(graph, key);
  assert.deepEqual(restored?.seed, seed);
  assert.notEqual(restored?.seed, seed);
  const both = await Promise.all([cache.lookup(graph, key), cache.lookup(graph, key)]);
  for (const result of both) assert.deepEqual(result?.seed, seed);
  for (const input of [
    { ...graph, nodes: [...graph.nodes].reverse() },
    { ...graph, edges: [{ source: "a", target: "b", id: "edge" }] },
    { ...graph, nodes: graph.nodes.slice(1) },
    { ...graph, nodes: [...graph.nodes, { id: "new", label: "new" }] },
    { ...graph, nodes: graph.nodes.map(n => ({ ...n, label: "new" })) },
  ]) assert.equal((await cache.lookup(input, JSON.stringify(input)))?.seed, undefined);
  app.value = String(app.value).slice(0,-4);
  assert.equal((await cache.lookup(graph, key))?.seed, undefined);
  await (await cache.lookup(graph, key))!.save!(seed);
  assert.deepEqual((await cache.lookup(graph, key))?.seed, seed);
});

test("clear cancels pending writes, storage errors and oversized payloads are harmless", async () => {
  const { app, cache } = fixture();
  const miss = await cache.lookup(graph, key);
  const write = miss!.save!(seed);
  assert.ok(cache.clear());
  await write;
  assert.equal(app.value, null);
  await (await cache.lookup(graph, key))!.save!(Array(16000).fill(seed[0]));
  assert.equal(app.value, null);
  app.saveLocalStorage = () => { throw Error("quota"); };
  await (await cache.lookup(graph, key))!.save!(seed);
  assert.equal(cache.clear(), false);
  app.loadLocalStorage = () => { throw Error("no access"); };
  assert.equal(await cache.lookup(graph, key), undefined);
});
