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
import { paletteAssignments } from "./network-palette";
import { createNetworkControls } from "./network-controls";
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
  clearLayouts(): void {
    this.layoutEpoch++;
    this.layouts.clear();
  }
  async load(): Promise<void> {
    if (this.disposed) throw new Error("Atlas 已卸载。");
    if (this.resources) return;
    if (this.api.ATLAS_NETWORK_API_VERSION !== 2)
      throw new Error(
        "Atlas 签名制品不含通用网络接口 v2，请安装匹配版本的完整插件包。",
      );
    this.resources = createRuntimeAssetUrls(__ATLAS_ASSETS__);
    this.layoutUrl = this.resources.layoutUrl;
    this.assets = {
      workerUrl: this.resources.workerUrl,
      wasmUrl: this.resources.wasmUrl,
    };
  }
  prepare(
    graph: NetworkData,
    signal: AbortSignal,
  ): Promise<{ seed: NetworkLayoutPoint[] }> {
    return new Promise((resolve, reject) => {
      if (signal.aborted) {
        reject(new DOMException("Cancelled", "AbortError"));
        return;
      }
      if (this.disposed || !this.resources) {
        reject(new Error("Atlas 运行资源尚未就绪。"));
        return;
      }
      // Match every solver input, including order. Keep no mutable renderer state.
      const key = JSON.stringify(graph);
      const cached = this.layouts.get(key);
      if (cached) {
        this.layouts.delete(key);
        this.layouts.set(key, cached);
        resolve({ seed: structuredClone(cached) });
        return;
      }
      const epoch = this.layoutEpoch;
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
        reject(new Error("布局计算超时，请缩小可见范围后重试。"));
      }, 120000);
      signal.addEventListener("abort", abort, { once: true });
      worker.onmessage = (
        event: MessageEvent<{ error?: string; seed: NetworkLayoutPoint[] }>,
      ) => {
        cleanup();
        if (event.data.error) reject(new Error(event.data.error));
        else {
          const { seed } = event.data;
          if (epoch === this.layoutEpoch && !this.disposed && !signal.aborted &&
              key.length <= 4_000_000 && seed.length <= 10_000) {
            this.layouts.set(key, structuredClone(seed));
            while (this.layouts.size > 2)
              this.layouts.delete(this.layouts.keys().next().value!);
          }
          resolve(event.data);
        }
      };
      worker.onerror = () => {
        cleanup();
        reject(new Error("Atlas 布局线程不可用，请重试。"));
      };
      try {
        worker.postMessage(graph);
      } catch (error) {
        cleanup();
        reject(
          error instanceof Error
            ? error
            : new Error("Atlas 布局消息发送失败。"),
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
    if (!this.assets) throw new Error("Atlas 运行资源尚未就绪。");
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
          groups.map((group) => [group, group.replace(/^\d+-/u, "")]),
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
      "all",
    );
    const [mode, setMode] = createSignal<NetworkPlayMode>();
    const controls = createNetworkControls(element, {
      mode: setMode,
      node: (id) => isNote(id) ? source().nodes.get(id) : undefined,
      domains: () => new Set(source().graph.nodes
        .filter((n) => isNote(n.id) && n.group && n.group !== "未分类")
        .map((n) => n.group)).size,
      select: selectNode,
      edges: setEdgeMode,
      open: openNode,
    });
    function selectNode(id: string | undefined) {
      const current = source();
      const node = id === undefined ? undefined : current.nodes.get(id);
      controls.selection(node, id !== undefined && current.linked.has(id));
      setSelected(node?.id);
    }
    const props: NetworkAtlasProps = {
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
    this.clearLayouts();
    this.assets = undefined;
    this.resources?.dispose();
    this.resources = undefined;
    this.layoutUrl = "";
  }
}
