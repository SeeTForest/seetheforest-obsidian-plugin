import { t } from "./i18n";
import { groupLabel } from "./graph";
// Pixi's CSP entry installs static shader synchronizers before Atlas renders.
import "pixi.js/unsafe-eval";
import { createComponent, createSignal } from "solid-js";
import { render } from "solid-js/web";
import * as atlas from "@seetheforest/atlas/solid";
import type {
  NetworkData,
  NetworkNode,
  NetworkLayoutPoint,
  NetworkAtlasProps,
  NetworkPlayMode,
} from "@seetheforest/atlas";
import type { LayoutCache } from "./layout-cache";
import { paletteAssignments } from "./network-palette";
import { createNetworkControls } from "./network-controls";
import { pickHighlights } from "./share";
import {
  createRuntimeAssetUrls,
  type EmbeddedRuntimeAssets,
  type RuntimeAssetUrls,
} from "./runtime-assets";

declare const __ATLAS_ASSETS__: EmbeddedRuntimeAssets;
/** The only runtime Atlas import. No upstream source links or artifact rewriting. */
export class AtlasRuntime {
  private disposed = false;
  private resources?: RuntimeAssetUrls;
  private assets?: { workerUrl: string; wasmUrl: string };
  private layoutUrl = "";
  private api = atlas;
  private layouts = new Map<string, NetworkLayoutPoint[]>();
  private layoutEpoch = 0;
  private pending = new Map<string, {
    controller: AbortController;
    result: Promise<NetworkLayoutPoint[]>;
    users: number;
  }>();
  clearLayouts(): void {
    this.layoutEpoch++;
    this.layouts.clear();
    // Existing panels may finish, but no later request can reuse a cleared job.
    this.pending.clear();
  }
  async load(): Promise<void> {
    if (this.disposed) throw new Error(t("Atlas has been unloaded."));
    if (this.resources) return;
    if (this.api.ATLAS_NETWORK_API_VERSION !== 2)
      throw new Error(
        t("This Atlas package lacks Network API v2. Reinstall the complete plugin."),
      );
    this.resources = createRuntimeAssetUrls(__ATLAS_ASSETS__);
    this.layoutUrl = this.resources.layoutUrl;
    this.assets = {
      workerUrl: this.resources.workerUrl,
      wasmUrl: this.resources.wasmUrl,
    };
  }
  async prepare(
    graph: NetworkData,
    signal: AbortSignal,
    cache?: LayoutCache,
    phase?: (state: "layout" | "checking") => void,
  ): Promise<{ seed: NetworkLayoutPoint[] }> {
    const check = () => {
      if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
      if (this.disposed || !this.resources) throw new Error(t("Atlas resources are not ready yet."));
    };
    check();
    const key = JSON.stringify(graph);
    const cached = this.layouts.get(key);
    if (cached) {
      this.layouts.delete(key);
      this.layouts.set(key, cached);
      return { seed: structuredClone(cached) };
    }
    const epoch = this.layoutEpoch;
    const remember = (seed: NetworkLayoutPoint[]) => {
      if (epoch !== this.layoutEpoch || key.length > 4_000_000 || seed.length > 10_000) return;
      this.layouts.set(key, structuredClone(seed));
      while (this.layouts.size > 2) this.layouts.delete(this.layouts.keys().next().value!);
    };
    let save: ((seed: NetworkLayoutPoint[]) => Promise<void>) | undefined;
    if (cache && graph.nodes.length >= 500 && graph.nodes.length <= 10_000 &&
        key.length <= 4_000_000) {
      phase?.("checking");
      const hit = await cache.lookup(graph, key);
      check();
      if (hit?.seed && epoch === this.layoutEpoch) {
        remember(hit.seed);
        return { seed: hit.seed };
      }
      save = hit?.save;
    }
    phase?.("layout");
    // Simultaneously restored panels share only the immutable initial solve.
    // Each panel owns its cancellation, mutable seed and subsequent physics.
    let task = this.pending.get(key);
    if (!task) {
      const controller = new AbortController();
      task = { controller, result: this.solve(graph, controller.signal), users: 0 };
      this.pending.set(key, task);
    }
    const shared = task;
    shared.users++;
    return new Promise((resolve, reject) => {
      const release = () => {
        signal.removeEventListener("abort", abort);
        if (--shared.users === 0) {
          if (this.pending.get(key) === shared) this.pending.delete(key);
          shared.controller.abort();
        }
      };
      const abort = () => {
        release();
        reject(new DOMException("Cancelled", "AbortError"));
      };
      signal.addEventListener("abort", abort, { once: true });
      shared.result.then(seed => {
        if (signal.aborted) return;
        release();
        if (!this.disposed && epoch === this.layoutEpoch) {
          remember(seed);
          void save?.(seed);
        }
        // The final reader can own the original after all other copies are made.
        resolve({ seed: shared.users ? structuredClone(seed) : seed });
      }, (error: unknown) => {
        if (signal.aborted) return;
        release();
        reject(error instanceof Error ? error : new Error(t("Could not prepare the layout.")));
      });
    });
  }

  private solve(graph: NetworkData, signal: AbortSignal): Promise<NetworkLayoutPoint[]> {
    return new Promise((resolve, reject) => {
      const worker = new Worker(this.layoutUrl, {
        name: "seetheforest-layout",
      });
      const cleanup = () => {
        window.clearTimeout(timeout);
        worker.terminate();
        signal.removeEventListener("abort", abort);
      };
      const abort = () => {
        cleanup();
        reject(new DOMException("Cancelled", "AbortError"));
      };
      const timeout = window.setTimeout(() => {
        cleanup();
        reject(new Error(t("Layout timed out. Narrow the graph and try again.")));
      }, 120000);
      signal.addEventListener("abort", abort, { once: true });
      worker.onmessage = (
        event: MessageEvent<{ error?: boolean; seed: NetworkLayoutPoint[] }>,
      ) => {
        cleanup();
        if (event.data.error) reject(new Error(t("Atlas could not prepare the layout. Try again.")));
        else resolve(event.data.seed);
      };
      worker.onerror = () => {
        cleanup();
        reject(new Error(t("The Atlas layout worker is unavailable. Try again.")));
      };
      try {
        worker.postMessage(graph);
      } catch (error) {
        cleanup();
        reject(
          error instanceof Error
            ? error
            : new Error(t("Could not send the layout request.")),
        );
      }
    });
  }
  mount(
    element: HTMLElement,
    graph: NetworkData,
    prepared: { seed: NetworkLayoutPoint[] },
    colors: Record<string, string>,
    openNode: (node: NetworkNode, event: MouseEvent | KeyboardEvent) => void,
    contextMenu: (node: NetworkNode, event: MouseEvent) => void,
    isNote = (id: string) => id.startsWith("note:"),
  ) {
    if (!this.assets) throw new Error(t("Atlas resources are not ready yet."));
    const snapshot = (
      graph: NetworkData,
      seed: NetworkLayoutPoint[],
      colors: Record<string, string>,
    ) => {
      const groups = [...new Set(graph.nodes.map((n) => n.group ?? ""))].sort();
      return {
        graph,
        seed,
        nodes: new Map(graph.nodes.map((node) => [node.id, node])),
        linked: new Set(
          graph.edges.flatMap((edge) => [edge.source, edge.target]),
        ),
        groups,
        palette: paletteAssignments(groups),
        labels: Object.fromEntries(
          groups.map((group) => [group, groupLabel(group)]),
        ),
        data: Object.keys(colors).length
          ? {
              nodes: graph.nodes.map((node) =>
                colors[node.id] ? { ...node, color: colors[node.id] } : node,
              ),
              edges: graph.edges,
            }
          : graph,
      };
    };
    const [source, update] = createSignal(
      snapshot(graph, prepared.seed, colors),
    );
    const [selected, setSelected] = createSignal<string>();
    const [edgeMode, setEdgeMode] = createSignal<"none" | "skeleton" | "all">(
      "none",
    );
    const [mode, setMode] = createSignal<NetworkPlayMode>();
    const controls = createNetworkControls(element, {
      initialEdges: edgeMode(),
      mode: setMode,
      node: (id) => isNote(id) ? source().nodes.get(id) : undefined,
      domains: () => new Set(source().graph.nodes
        .filter((n) => isNote(n.id) && n.group && n.group !== "未分类")
        .map((n) => n.group)).size,
      select: selectNode,
      edges: setEdgeMode,
      open: openNode,
      shareSource: () => {
        const current = source();
        const edges = edgeMode();
        return {
          nodes: current.graph.nodes.length,
          edges: current.graph.edges.length,
          edgesVisible: edges !== "none",
          highlights: () => pickHighlights(current.seed, id =>
            isNote(id) ? current.nodes.get(id)?.label : undefined),
          mount: (stage: HTMLElement, showEdges: boolean) => render(() => createComponent(this.api.NetworkAtlas, {
            data: current.data,
            layout: structuredClone(current.seed),
            paletteGroups: current.groups,
            paletteAssignments: current.palette,
            runtimeAssets: this.assets,
            edgeVisibility: showEdges ? (edges === "skeleton" ? "skeleton" : "all") : "none",
            labelLimit: 0,
            groupLabels: false,
          }), stage),
        };
      },
    });
    function selectNode(id: string | undefined) {
      const current = source();
      const node = id === undefined ? undefined : current.nodes.get(id);
      controls.selection(node, id !== undefined && current.linked.has(id));
      setSelected(node?.id);
    }
    const props: NetworkAtlasProps = {
      title: t("Knowledge graph"),
      description: t("Select a star to preview a note and its links."),
      get playMode() { return mode(); },
      // Match the signed Atlas options used by the Blog, without any host physics.
      blackHoleStrengthScale: 0.85,
      blackHoleGrowth: true,
      weightedStars: true,
      urchinEnergy: true,
      onPlayEvent: (event) => controls.games.event(event),
      onPlayField: (field) => controls.games.field(field),
      get data() {
        return source().data;
      },
      get layout() {
        return source().seed;
      },
      get selectedId() {
        return selected();
      },
      get edgeVisibility() {
        return edgeMode();
      },
      get paletteGroups() {
        return source().groups;
      },
      get paletteAssignments() {
        return source().palette;
      },
      get groupLabels() {
        return source().labels;
      },
      labelLimit: 24,
      runtimeAssets: this.assets,
      labelObstacles: controls.obstacles,
      selectionObstacle: controls.inspector,
      onSelect: (id) => { if (!mode()) selectNode(id); },
      onHover: (id) =>
        controls.hover(mode() || id === undefined ? undefined : source().nodes.get(id)),
      onContextMenu: (id, event) => {
        const node = source().nodes.get(id);
        if (!mode() && node) contextMenu(node, event);
      },
      onController: controls.controller,
      onAssemblyState: (state, message) =>
        controls.assemblyState(state, message),
    };
    const dispose = render(
      () => createComponent(this.api.NetworkAtlas, props),
      controls.canvas,
    );
    return {
      stopPlay: () => controls.games.stop(),
      update: (
        next: NetworkData,
        seed: NetworkLayoutPoint[],
        colors: Record<string, string>,
      ) => {
        controls.games.stop();
        update(snapshot(next, seed, colors));
        controls.updateNodes(source().nodes);
        selectNode(selected());
      },
      dispose: () => {
        dispose();
        controls.dispose();
      },
    };
  }

  dispose(): void {
    this.disposed = true;
    for (const task of this.pending.values()) task.controller.abort();
    this.clearLayouts();
    this.assets = undefined;
    this.resources?.dispose();
    this.resources = undefined;
    this.layoutUrl = "";
  }
}
