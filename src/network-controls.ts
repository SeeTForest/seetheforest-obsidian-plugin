import { isChinese, t } from "./i18n";
import { groupLabel } from "./graph";
// Build controls in the owning Obsidian window, including detached panels.
import { createPlayControls } from "./play-controls";
import { openShare } from "./share-dialog";
import type { ShareSource } from "./share";
import { recordClip } from "./share-video";
import type { NetworkController, NetworkNode, NetworkPlayMode } from "@seetheforest/atlas";

/** Host UI only. Graph drawing, hit testing, keyboard nodes and camera stay in Atlas. */
export function createNetworkControls(
  element: HTMLElement,
  callbacks: {
    initialEdges: "none" | "skeleton" | "all";
    shareSource(): ShareSource;
    mode(value?: NetworkPlayMode): void;
    node(id: string): NetworkNode | undefined;
    domains(): number;
    select(id: string | undefined): void;
    edges(mode: "none" | "skeleton" | "all"): void;
    open(node: NetworkNode, event: MouseEvent | KeyboardEvent): void;
  },
) {
  const doc = element.ownerDocument;
  const owner = doc.defaultView as (Window & { createEl?: typeof createEl }) | null;
  const create = <K extends keyof HTMLElementTagNameMap>(tag: K) =>
    owner?.createEl?.(tag) ?? createEl(tag);
  const root = create("section");
  root.className = "stf-network";
  const canvas = create("div");
  canvas.className = "stf-network-canvas";
  root.append(canvas);
  const edges = create("div");
  edges.className = "atlas-edge-visibility";
  edges.setAttribute("role", "group");
  edges.setAttribute("aria-label", t("Link visibility"));
  const caption = create("span");
  caption.textContent = t("Links");
  edges.append(caption);
  for (const [mode, label] of [
    ["none", t("None")],
    ["skeleton", t("Backbone")],
    ["all", t("All")],
  ] as const) {
    const button = create("button");
    button.type = "button";
    button.textContent = label;
    button.title = mode === "none" ? t("Show links only on hover or selection")
      : mode === "skeleton" ? t("Show backbone links only") : t("Show all links");
    button.dataset.edgeVisibilityMode = mode;
    button.setAttribute("aria-pressed", String(mode === callbacks.initialEdges));
    button.addEventListener("click", () => {
      callbacks.edges(mode);
      for (const child of edges.querySelectorAll("button"))
        child.setAttribute("aria-pressed", String(child === button));
    });
    edges.append(button);
  }
  const assembly = create("div");
  assembly.className = "atlas-assembly-controls";
  const play = create("button");
  play.type = "button";
  play.textContent = t("Watch formation");
  const status = create("span");
  status.setAttribute("role", "status");
  let controller: NetworkController | undefined;
  let playing = false;
  play.addEventListener("click", () => {
    games.stop();
    if (playing) controller?.stopAssembly?.();
    else {
      callbacks.select(undefined);
      controller?.playAssembly?.();
    }
  });
  let closeShare: (() => void) | undefined;
  function previewShare(source: ShareSource | Blob) {
    closeShare?.();
    closeShare = openShare(root, create, source, () => { closeShare = undefined; });
  }
  const exportButton = create("button");
  exportButton.type = "button";
  exportButton.className = "stf-share-open";
  exportButton.textContent = t("Share graph");
  exportButton.addEventListener("click", () => previewShare(callbacks.shareSource()));
  assembly.append(play, status, exportButton);
  const trail = create("nav");
  trail.className = "stf-network-trail";
  trail.setAttribute("aria-label", t("Exploration path"));
  trail.hidden = true;
  let path: NetworkNode[] = [];
  const preview = create("aside");
  preview.className = "stf-network-preview";
  preview.setAttribute("aria-hidden", "true");
  function showPreview(visible: boolean) {
    preview.hidden = !visible;
    root.toggleAttribute("data-preview", visible);
  }
  showPreview(false);
  root.append(edges, assembly, trail, preview);
  element.append(root);
  let inspector: HTMLElement | undefined;
  const games = createPlayControls(create, root, {
    record: (sound, progress, done) => recordClip(canvas, create, sound, progress, (clip) => {
      done(Boolean(clip));
      if (clip) previewShare(clip);
    }),
    node: (id) => callbacks.node(id),
    domains: () => callbacks.domains(),
    mode(value) {
      if (value) {
        if (playing) controller?.stopAssembly?.();
        callbacks.select(undefined);
      }
      callbacks.mode(value);
    },
    restore: () => controller?.restoreClearedNodes?.(),
    discover: (id) => callbacks.select(id),
  });
  const escape = (event: KeyboardEvent) => {
    if (root.querySelector("dialog[open]")) return;
    if (event.key === "Escape" && games.active()) {
      event.preventDefault();
      games.escape();
    } else if (event.key === "Escape" && inspector) {
      event.preventDefault();
      callbacks.select(undefined);
      canvas.querySelector<HTMLElement>("button[tabindex='0']")?.focus();
    }
  };
  root.addEventListener("keydown", escape);
  function renderTrail() {
    trail.replaceChildren();
    trail.hidden = path.length === 0;
    const caption = create("span");
    caption.textContent = t("Path");
    trail.append(caption);
    for (const item of path) {
      const step = create("button");
      step.type = "button";
      step.textContent = item.label;
      step.addEventListener("click", () => callbacks.select(item.id));
      trail.append(step);
    }
  }
  return {
    canvas,
    games,
    updateNodes(nodes: Map<string, NetworkNode>) {
      closeShare?.();
      path = path.flatMap((node) =>
        nodes.has(node.id) ? [nodes.get(node.id)!] : [],
      );
      renderTrail();
    },
    obstacles: () => [
      edges,
      games.bar,
      assembly,
      ...(!trail.hidden ? [trail] : []),
      ...(inspector ? [inspector] : []),
    ],
    inspector: () => inspector,
    controller: (value: NetworkController) => {
      controller = value;
    },
    hover(node: NetworkNode | undefined) {
      preview.replaceChildren();
      showPreview(Boolean(node));
      if (!node) return;
      const role = create("span");
      role.textContent = node.role === "hub" ? t("Topic hub") : t("Note");
      const label = create("strong");
      label.textContent = node.label;
      preview.append(role, label);
    },
    assemblyState(
      state: "playing" | "complete" | "cancelled" | "error",
      message?: string,
    ) {
      playing = state === "playing";
      play.textContent = playing ? t("Stop formation") : t("Watch formation");
      status.textContent =
        state === "error" ? (message ?? t("Could not play the animation. Try again.")) : "";
    },
    selection(node: NetworkNode | undefined, linked: boolean) {
      inspector?.remove();
      inspector = undefined;
      root.toggleAttribute("data-inspector", Boolean(node));
      showPreview(false);
      if (!node) return;
      const previous = path.findIndex((item) => item.id === node.id);
      path =
        previous >= 0 ? [...path.slice(0, previous), node] : [...path, node];
      renderTrail();
      inspector = create("aside");
      inspector.className = "atlas-inspector atlas-inspector--immersive";
      inspector.setAttribute("aria-live", "polite");
      inspector.setAttribute("aria-label", node.label + t(" preview"));
      const close = create("button");
      close.type = "button";
      close.className = "atlas-inspector__close";
      close.textContent = "×";
      close.setAttribute("aria-label", t("Close preview"));
      close.addEventListener("click", () => callbacks.select(undefined));
      const group = create("span");
      group.className = "atlas-inspector__index";
      group.textContent = groupLabel(node.group);
      const title = create("h3");
      title.textContent = node.label;
      inspector.append(close, group, title);
      if (linked) {
        const relation = create("details");
        relation.className = "atlas-inspector__relation";
        const label = create("summary");
        label.textContent = t("Why connected?");
        relation.append(
          label,
          node.id.startsWith("tag:")
            ? t("This note uses the tag.")
            : node.id.startsWith("missing:")
              ? t("This link points to a note that does not yet exist.")
              : t("Highlighted links connect directly to this node."),
        );
        inspector.append(relation);
      }
      const read = create("a");
      read.className = "atlas-inspector__primary";
      read.href = `#${encodeURIComponent(node.id)}`;
      const action = node.id.startsWith("tag:") ? t("Filter by this tag")
        : node.id.startsWith("missing:") ? t("Open unresolved link…")
          : isChinese() ? "阅读原文" : t("Open note");
      read.append(action, " ");
      const arrow = create("span");
      arrow.textContent = "→";
      arrow.setAttribute("aria-hidden", "true");
      read.append(arrow);
      read.addEventListener("click", (event) => {
        event.preventDefault();
        callbacks.open(node, event);
      });
      inspector.append(read);
      root.append(inspector);
    },
    dispose() {
      closeShare?.();
      games.dispose();
      controller = undefined;
      path = [];
      root.remove();
    },
  };
}
