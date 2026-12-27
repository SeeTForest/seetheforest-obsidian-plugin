import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

test("layout timeout and cleanup use the same browser window timer namespace", async () => {
  const bundled = await build({
    entryPoints: [fileURLToPath(new URL("../src/atlas-adapter.ts", import.meta.url))],
    bundle: true, write: false, platform: "node", format: "cjs", target: "node24",
    external: ["pixi.js/unsafe-eval", "solid-js", "solid-js/web", "@seetheforest/atlas/solid", "./runtime-assets", "./network-controls"],
    define: { __ATLAS_ASSETS__: "{}" },
  });
  for (const finish of ["success", "abort", "timeout", "worker-error", "shared", "independent-seeds"] as const) {
    const timers = new Map<number, () => void>();
    let cleared = 0;
    let terminated = 0;
    let worker: any;
    const timerWindow = {
      setTimeout(callback: () => void, delay: number) { assert.equal(delay, 120000); timers.set(41, callback); return 41; },
      clearTimeout(id: number) { assert.equal(id, 41); cleared++; timers.delete(id); },
    };
    class WorkerDouble {
      constructor() { worker = this; }
      postMessage() {}
      terminate() { terminated++; }
    }
    const module = { exports: {} as any };
    const requireDouble = (id: string) => {
      if (id === "pixi.js/unsafe-eval") return {};
      if (id === "solid-js" || id === "solid-js/web" || id === "./network-controls") return {};
      if (id === "@seetheforest/atlas/solid") return { ATLAS_NETWORK_API_VERSION: 2 };
      if (id === "./runtime-assets") return { createRuntimeAssetUrls: () => ({ layoutUrl: "blob:layout", dispose() {} }) };
      throw Error(id);
    };
    const forbiddenGlobalTimer = () => { throw Error("Unexpected non-window timer"); };
    new Function("require", "module", "exports", "window", "Worker", "setTimeout", "clearTimeout", bundled.outputFiles[0]!.text)(
      requireDouble, module, module.exports, timerWindow, WorkerDouble, forbiddenGlobalTimer, forbiddenGlobalTimer,
    );
    const runtime = new module.exports.AtlasRuntime();
    await runtime.load();
    const controller = new AbortController();
    const preparing = runtime.prepare({ nodes: [], edges: [] }, controller.signal);
    if (finish === "shared" || finish === "independent-seeds") {
      const firstWorker = worker;
      const second = runtime.prepare({ nodes: [], edges: [] }, new AbortController().signal);
      assert.equal(firstWorker, worker);
      if (finish === "shared") {
        controller.abort();
        await assert.rejects(preparing, /Cancelled/);
        assert.equal(terminated, 0);
      }
      worker.onmessage({ data: { seed: [{ x: 1 }] } });
      if (finish === "independent-seeds") (await preparing).seed[0].x = 100;
      assert.equal((await second).seed[0].x, 1);
    } else if (finish === "success") {
      worker.onmessage({ data: { seed: [] } });
      assert.deepEqual(await preparing, { seed: [] });
    } else {
      const rejected = assert.rejects(preparing, finish === "abort" ? /Cancelled/ : finish === "timeout" ? /timed out/ : /worker is unavailable/);
      if (finish === "abort") controller.abort();
      else if (finish === "timeout") timers.get(41)!();
      else worker.onerror();
      await rejected;
    }
    controller.abort();
    assert.equal(terminated, 1);
    assert.equal(cleared, 1);
    assert.equal(timers.size, 0);
    runtime.dispose();
  }
});

test("Atlas adapter opts into selection-only nodes and delegates explicit reading unchanged", async () => {
  const bundled = await build({
    entryPoints: [
      fileURLToPath(new URL("../src/atlas-adapter.ts", import.meta.url)),
    ],
    bundle: true,
    write: false,
    platform: "node",
    format: "cjs",
    target: "node24",
    external: [
      "pixi.js/unsafe-eval",
      "solid-js",
      "solid-js/web",
      "@seetheforest/atlas/solid",
      "./runtime-assets", "./network-controls",
    ],
    define: { __ATLAS_ASSETS__: "{}" },
  });
  let captured: any;
  let opened: unknown;
  let context: unknown;
  let disposed = 0;
  let actions: any;
  let selection: unknown;
  let controlsDisposed = 0;
  const module = { exports: {} as any };
  const requireDouble = (id: string) => {
    if (id === "pixi.js/unsafe-eval") return {};
    if (id === "solid-js")
      return {
        createSignal: (initial: unknown) => {
          let value = initial;
          return [
            () => value,
            (next: unknown) => {
              value = next;
            },
          ];
        },
        createComponent: (_component: unknown, props: unknown) => {
          captured = props;
          return {};
        },
      };
    if (id === "solid-js/web")
      return {
        render: (callback: () => void) => {
          callback();
          return () => {
            disposed++;
          };
        },
      };
    if (id === "@seetheforest/atlas/solid")
      return { ATLAS_NETWORK_API_VERSION: 2, NetworkAtlas: () => {} };
    if (id === "./network-controls") return { createNetworkControls: (_element: unknown, callbacks: unknown) => {
      actions = callbacks;
      return { canvas: {}, games: { stop() {} }, obstacles: () => [], inspector: () => undefined, controller() {}, assemblyState() {}, updateNodes() {},
        selection: (node: unknown) => { selection = node; }, dispose: () => { controlsDisposed++; } };
    }};
    if (id === "./runtime-assets")
      return {
        createRuntimeAssetUrls: () => ({
          workerUrl: "blob:worker",
          wasmUrl: "blob:wasm",
          layoutUrl: "blob:layout",
          dispose() {},
        }),
      };
    throw Error(`Unexpected dependency: ${id}`);
  };
  new Function("require", "module", "exports", bundled.outputFiles[0]!.text)(
    requireDouble,
    module,
    module.exports,
  );
  const runtime = new module.exports.AtlasRuntime();
  await runtime.load();
  const node = { id: "note:exact-id", label: "原生笔记", group: "工程" };
  const graph = { nodes: [node], edges: [] };
  const mounted = runtime.mount(
    {},
    graph,
    { seed: [] },
    {},
    (node: unknown, event: unknown) => {
      opened = [node, event];
    },
    (node: unknown, event: unknown) => {
      context = [node, event];
    },
  );
  assert.equal(captured.data, graph);
  assert.equal(captured.playMode, undefined);
  assert.equal(captured.blackHoleStrengthScale, 0.85);
  assert.equal(captured.blackHoleGrowth, true);
  assert.equal(captured.weightedStars, true);
  assert.equal(captured.urchinEnergy, true);
  assert.equal(captured.data, captured.data, "Network input identity remains stable between reads");
  assert.equal(captured.selectedId, undefined);
  assert.equal(opened, undefined);
  const event = { ctrlKey: true };
  captured.onSelect(node.id, event);
  assert.equal(captured.selectedId, node.id);
  assert.equal(selection, node);
  assert.equal(opened, undefined, "Selecting a node must not open a note");
  actions.open(node, event);
  assert.deepEqual(opened, [node, event]);
  captured.onContextMenu(node.id, event);
  assert.deepEqual(context, [node, event]);
  assert.equal(captured.edgeVisibility, "none");
  assert.equal(actions.initialEdges, "none");
  actions.edges("skeleton");
  assert.equal(captured.edgeVisibility, "skeleton");
  mounted.update(graph, [], { [node.id]: "#aabbcc" });
  assert.equal(captured.data.nodes[0].color, "#aabbcc");
  assert.equal(captured.data, captured.data);
  assert.equal(captured.data.edges, graph.edges);
  assert.equal((node as any).color, undefined, "Query colors do not mutate the indexed graph");
  mounted.update({nodes: [], edges: []}, [], {});
  assert.equal(captured.selectedId, undefined, "Filtering removes a stale selection");
  mounted.dispose();
  runtime.dispose();
  assert.equal(disposed, 1);
  assert.equal(controlsDisposed, 1);
});
