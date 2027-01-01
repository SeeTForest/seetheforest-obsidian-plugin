import { t, graphCounts, setLanguage, isChinese } from "./i18n";
import {
  Plugin,
  addIcon,
  removeIcon,
  ItemView,
  PluginSettingTab,
  Setting,
  TFile,
  Keymap,
  Notice,
  Modal,
  Menu,
  requireApiVersion,
  type App,
  type WorkspaceLeaf,
  type ViewStateResult,
} from "obsidian";
import { AtlasRuntime } from "./atlas-adapter";
import { afterLoadingPaint, watchAtlasReady } from "./atlas-readiness";
import { LayoutCache } from "./layout-cache";
import { LoadingStatus } from "./loading-status";
import { setTitleVisibility } from "./title-layer";
import {
  buildGraph,
  Identities,
  projectGraph,
  type NetworkData,
  type NetworkNode,
  type IndexedGraph,
  type Target,
} from "./graph";
import { normalizeSettings, DEFAULTS, type Settings } from "./settings";
import {
  THEME_OPTIONS,
  applyThemeToElements,
  getThemeOption,
  normalizeThemePreference,
  type ThemePreference,
} from "./themes";
import { createThemeSwitcher, type ThemeSwitcherHandle } from "./theme-switcher";
import { compileSearch, searchNeedsText } from "./search";
import { readSnapshot, type EntryCache } from "./vault-adapter";
import { LatestJob } from "./scheduler";
import {
  normalizeViewOptions,
  restoreViewState,
  type ViewOptions,
} from "./view-state";

const VIEW = "seetheforest-atlas";
// Obsidian registers the inner SVG in a 100 × 100 viewBox (docs/brand/toolbar.svg is 24 × 24).
const ATLAS_ICON = `<g transform="scale(4.166667)" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
  <circle cx="12" cy="12" r="9" stroke-width="1.45"/>
  <path d="M7.32 7.08L11.28 16.68L17.52 6.96M4.8 17.4L11.28 16.68L19.2 17.4" stroke-width=".9" opacity=".55"/>
  <path d="M4.8 17.4L12 3L19.2 17.4M3.36 14.52Q11.52 9.6 20.84 10.32" stroke-width="1.6"/>
  <g fill="currentColor" stroke="none">
    <circle cx="12" cy="3" r="1.55"/>
    <circle cx="4.8" cy="17.4" r="1.32"/>
    <circle cx="19.2" cy="17.4" r="1.32"/>
    <circle cx="20.84" cy="10.32" r="1.15"/>
  </g>
</g>`;

export default class ForestPlugin extends Plugin {
  settings = normalizeSettings(undefined);
  ids = new Identities();
  runtime = new AtlasRuntime();
  layoutCache!: LayoutCache;
  index?: IndexedGraph;
  error = "";
  ready = false;
  job?: LatestJob<IndexedGraph>;
  private saving = Promise.resolve();
  private alive = true;
  private entries: EntryCache = new Map();
  private savedRevision = 0;
  private queuedRevision = 0;
  private saveTimer?: number;
  private saveIdentities(): void {
    window.clearTimeout(this.saveTimer);
    if (this.ids.revision !== this.queuedRevision) void this.persist();
  }
  async onload(): Promise<void> {
    const loaded: unknown = await this.loadData();
    const data = loaded && typeof loaded === "object" ? loaded as Record<string, unknown> : {};
    if (!this.alive) return;
    this.settings = normalizeSettings(data?.settings);
    setLanguage(this.settings.language);
    this.error = t("Waiting for the note index…");
    this.layoutCache = new LayoutCache(this.app);
    this.ids = new Identities(data?.identities);
    addIcon(VIEW, ATLAS_ICON);
    this.registerView(VIEW, (leaf) => new ForestView(leaf, this));
    this.addRibbonIcon(VIEW, t("Open the global Atlas graph"), () => {
      this.runAction(() => this.open(false));
    });
    this.addCommand({
      id: "open-global",
      name: t("Open global graph"),
      callback: () => {
        this.runAction(() => this.open(false));
      },
    });
    this.addCommand({
      id: "open-local",
      name: t("Open local graph"),
      callback: () => {
        this.runAction(() => this.open(true));
      },
    });
    this.addCommand({
      id: "rebuild",
      name: t("Reload vault"),
      callback: () => this.rebuild(),
    });
    this.addCommand({
      id: "clear-cache",
      name: t("Clear graph cache"),
      callback: () => {
        this.runtime.clearLayouts();
        this.entries = new Map();
        new Notice(this.layoutCache.clear()
          ? t("Graph cache cleared. The current view is unchanged.")
          : t("Memory cache cleared. Could not clear the local layout cache."));
      },
    });
    this.addSettingTab(new ForestSettings(this.app, this));
    this.job = new LatestJob(
      async (cancelled) => {
        const snapshot = await readSnapshot(
          this.app,
          this.needsText(),
          cancelled,
          this.entries,
        );
        if (cancelled()) throw new Error("snapshot-cancelled");
        return buildGraph(snapshot, this.ids);
      },
      (index) => {
        this.index = index;
        this.error = "";
        this.views().forEach((view) => view.refresh());
        if (this.ids.revision !== this.queuedRevision) void this.persist();
      },
      (error) => {
        this.error =
          error instanceof Error ? error.message : t("Could not index notes. Try again.");
        this.views().forEach((view) => view.showError());
      },
    );
    this.register(() => this.job?.dispose());
    this.registerEvent(
      this.app.metadataCache.on("resolved", () => this.refresh(90)),
    );
    this.registerEvent(
      this.app.metadataCache.on("changed", (file) => this.invalidate(file.path)),
    );
    this.registerEvent(this.app.vault.on("create", (file) => this.invalidate(file.path)));
    this.registerEvent(this.app.vault.on("modify", (file) => this.invalidate(file.path)));
    this.registerEvent(
      this.app.vault.on("delete", (file) => {
        this.ids.remove(file.path);
        this.invalidate(file.path, true);
      }),
    );
    this.registerEvent(
      this.app.vault.on("rename", (file, oldPath) => {
        this.ids.rename(oldPath, file.path);
        this.views().forEach((view) => view.rename(oldPath, file.path));
        this.invalidate(oldPath, true);
        this.invalidate(file.path, true);
      }),
    );
    this.registerEvent(
      this.app.workspace.on("file-open", (file) => {
        if (file) this.views().forEach((view) => view.follow(file.path));
      }),
    );
    this.registerEvent(
      this.app.workspace.on("css-change", () => {
        this.applyTheme();
      }),
    );
    try {
      await this.runtime.load();
      if (!this.alive) return;
      this.ready = true;
    } catch (error) {
      if (!this.alive) return;
      this.error = error instanceof Error ? error.message : t("Could not load Atlas");
      new Notice(this.error);
    }
    this.app.workspace.onLayoutReady(() => {
      if (this.alive && !this.index) this.refresh(0);
    });
  }
  onunload(): void {
    if (!this.alive) return;
    removeIcon(VIEW);
    this.saveIdentities();
    this.alive = false;
    this.ready = false;
    this.job?.dispose();
    this.views().forEach((view) => view.release());
    // Obsidian owns registered-view teardown and workspace restoration.
    // Detaching here would remove the user's tabs on reload/update.
    this.entries.clear();
    this.index = undefined;
    this.runtime.dispose();
  }
  runAction(action: () => Promise<void>): void {
    if (!this.alive) return;
    void (async () => {
      try {
        await action();
      } catch {
        if (this.alive)
          new Notice(t("Could not open this item. Check the note and workspace, then try again."));
      }
    })();
  }
  views(): ForestView[] {
    return this.app.workspace
      .getLeavesOfType(VIEW)
      .map((leaf) => leaf.view)
      .filter((view): view is ForestView => view instanceof ForestView);
  }
  applyTheme(): void {
    this.views().forEach((view) => view.applyTheme());
  }
  async setTheme(theme: ThemePreference): Promise<void> {
    const next = normalizeThemePreference(theme);
    const changed = this.settings.theme !== next;
    this.settings.theme = next;
    this.applyTheme();
    if (changed) await this.persist();
  }
  private needsText(views = this.views()): boolean {
    return views.some((view) => view.needsText()) ||
      this.settings.exclusions.some(searchNeedsText) ||
      this.settings.groups.some((group) => searchNeedsText(group.query));
  }
  private invalidate(path: string, subtree = false): void {
    this.entries.delete(path);
    if (subtree) {
      for (const key of this.entries.keys())
        if (key.startsWith(path + "/")) this.entries.delete(key);
    }
    this.refresh(90);
  }
  closePanel(closing: ForestView): void {
    const remaining = this.views().filter((view) => view !== closing);
    if (!remaining.length) {
      this.job?.cancel();
      this.index = undefined;
      this.entries.clear();
      if (this.queuedRevision !== this.ids.revision) void this.persist();
    } else if (closing.needsText() && !this.needsText(remaining)) {
      this.refresh();
    }
  }
  rebuild(): void {
    this.layoutCache.clear();
    this.entries = new Map();
    this.runtime.clearLayouts();
    this.views().forEach((view) => view.invalidateLayout());
    this.refresh(0);
  }
  refresh(delay?: number): void {
    if (!this.alive || !this.ready) return;
    if (!this.views().length) {
      if (this.queuedRevision !== this.ids.revision) {
        window.clearTimeout(this.saveTimer);
        this.saveTimer = window.setTimeout(() => this.saveIdentities(), 200);
      }
      return;
    }
    this.job?.request(delay);
  }
  persist(): Promise<void> {
    if (!this.alive) return Promise.resolve();
    window.clearTimeout(this.saveTimer);
    const revision = this.ids.revision;
    this.queuedRevision = revision;
    const data = {
      schemaVersion: 1,
      settings: structuredClone(this.settings),
      identities: { ...this.ids.paths },
    };
    // Preserve writes explicitly requested before unload; reject only new
    // requests after unload, rather than silently dropping a user's setting.
    this.saving = this.saving.catch(() => {}).then(async () => {
      await this.saveData(data);
      this.savedRevision = revision;
    });
    return this.saving.catch(() => {
      if (this.queuedRevision === revision) this.queuedRevision = this.savedRevision;
      if (this.alive) new Notice(t("Could not save Atlas settings. Check your vault’s write permissions."));
    });
  }
  async open(local: boolean): Promise<void> {
    if (!this.alive) return;
    const path = this.app.workspace.getActiveFile()?.path;
    const leaf = local
      ? (this.app.workspace.getRightLeaf(false) ??
        this.app.workspace.getLeaf("split"))
      : this.app.workspace.getLeaf("tab");
    await leaf.setViewState({
      type: VIEW,
      active: true,
      state: { local, centerPath: path },
    });
    if (this.alive) await this.app.workspace.revealLeaf(leaf);
  }
}

class ForestView extends ItemView {
  private local = false;
  private centerPath = "";
  private options: ViewOptions;
  private syncControls: Array<() => void> = [];
  private status?: HTMLElement;
  private stage?: HTMLElement;
  private text?: HTMLElement;
  private mounted?: ReturnType<AtlasRuntime["mount"]>;
  private rendered = "";
  private listRevision = -1;
  private reader?: WorkspaceLeaf;
  private layoutAbort?: AbortController;
  private loading?: LoadingStatus;
  private themeSwitcher?: ThemeSwitcherHandle;
  constructor(
    leaf: WorkspaceLeaf,
    private plugin: ForestPlugin,
  ) {
    super(leaf);
    this.options = normalizeViewOptions(undefined, plugin.settings);
  }
  getViewType(): string {
    return VIEW;
  }
  getDisplayText(): string {
    return this.local ? t("Atlas · Local graph") : t("Atlas · Global graph");
  }
  getIcon(): string {
    return VIEW;
  }
  getState(): Record<string, unknown> {
    return {
      local: this.local,
      centerPath: this.centerPath,
      options: { ...this.options },
    };
  }
  async setState(
    state: Record<string, unknown>,
    result: ViewStateResult,
  ): Promise<void> {
    const restored = restoreViewState(state, this.plugin.settings);
    this.local = restored.local;
    this.centerPath = restored.centerPath;
    this.options = restored.options;
    this.syncControls.forEach((sync) => sync());
    await super.setState(state, result);
    if (this.needsText()) this.refreshQuery();
    else this.refresh();
  }
  async onOpen(): Promise<void> {
    this.contentEl.empty();
    this.syncControls = [];
    this.contentEl.addClass("stf-view");
    this.contentEl.setAttribute("lang", isChinese() ? "zh-CN" : "en");
    const tools = this.contentEl.createDiv({ cls: "stf-toolbar" });
    const identity = tools.createDiv({ cls: "stf-identity" });
    identity.createSpan({ cls: "stf-brand", text: t("Atlas") });
    const scope = identity.createSpan({ cls: "stf-scope" });
    this.syncControls.push(() => {
      scope.setText(this.local ? t("Local graph") : t("Global graph"));
    });
    this.status = tools.createDiv({
      cls: "stf-status",
      attr: { role: "status", "aria-live": "polite" },
    });
    const field = tools.createEl("label", { cls: "stf-search" });
    const search = field.createEl("input", {
      type: "search",
      placeholder: t("Search notes, path:, tag:, [property:value]"),
    });
    search.value = this.options.query;
    this.syncControls.push(() => {
      search.value = this.options.query;
    });
    search.setAttribute("aria-label", t("Filter notes"));
    this.registerDomEvent(search, "input", () => {
      this.updateOptions({ query: search.value });
    });
    this.themeSwitcher = createThemeSwitcher(tools, {
      getValue: () => this.plugin.settings.theme,
      onSelect: (next) => {
        void this.plugin.setTheme(next);
      },
      registerDomEvent: (target, type, callback) => {
        this.registerDomEvent(target, type, callback);
      },
      registerDocumentPointerDown: (doc, callback) => {
        this.registerDomEvent(doc, "pointerdown", callback);
      },
    });
    const retry = tools.createEl("button", {
      cls: "stf-refresh",
      attr: { "aria-label": t("Reload"), title: t("Reload notes and links") },
    });
    this.registerDomEvent(retry, "click", () => {
      this.plugin.rebuild();
    });
    const togglePanel = tools.createEl("button", {
      cls: "stf-toggle-panel",
      text: t("Filters & notes"),
      attr: { "aria-expanded": "false" },
    });
    const workspace = this.contentEl.createDiv({ cls: "stf-workspace" });
    const sidebar = workspace.createEl("aside", {
      cls: "stf-sidebar",
      attr: { "aria-label": t("Graph filters and note navigation") },
    });
    const setPanelOpen = (open: boolean) => {
      sidebar.hidden = !open;
      workspace.setAttribute("data-sidebar-open", String(open));
      togglePanel.setAttribute("aria-expanded", String(open));
    };
    setPanelOpen(false);
    this.registerDomEvent(togglePanel, "click", () => {
      setPanelOpen(Boolean(sidebar.hidden));
      if (!sidebar.hidden && details.open) this.renderText();
    });
    this.registerDomEvent(sidebar, "keydown", (event) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      setPanelOpen(false);
      togglePanel.focus({ preventScroll: true });
    });
    const controls = sidebar.createEl("details", { cls: "stf-filters" });
    controls.open = true;
    controls.createEl("summary", { text: t("Scope and filters") });
    const scopeNote = controls.createEl("p", { cls: "stf-panel-hint" });
    this.syncControls.push(() => {
      scopeNote.setText(
        this.local
          ? (isChinese() ? "围绕：" : "Centered on ") + (this.centerPath || t("Select a note first"))
          : t("Filters apply only to this graph."),
      );
    });
    const visibility = controls.createDiv({ cls: "stf-filter-group" });
    visibility.createEl("h3", { text: t("Show") });
    for (const [key, title] of [
      ["tags", t("Tags")],
      ["attachments", t("Attachments")],
      ["existingOnly", t("Existing notes only")],
      ["orphans", t("Orphans")],
    ] as const) {
      new Setting(visibility).setName(title).addToggle((toggle) => {
        toggle.setValue(this.options[key]).onChange((value) => {
          this.updateOptions({ [key]: value });
        });
        this.syncControls.push(() => {
          toggle.setValue(this.options[key]);
        });
      });
    }
    const appearance = controls.createDiv({ cls: "stf-filter-group" });
    appearance.createEl("h3", { text: t("Appearance") });
    new Setting(appearance)
      .setName(t("Show titles"))
      .setDesc(t("Hover to preview hidden titles."))
      .addToggle((toggle) => {
        toggle.setValue(this.options.showTitles).onChange((showTitles) => {
          this.options = normalizeViewOptions({ ...this.options, showTitles });
          this.syncControls.forEach((sync) => sync());
          this.app.workspace.requestSaveLayout();
          // Presentation only: do not index, prepare, update or remount Atlas.
        });
        this.syncControls.push(() => {
          toggle.setValue(this.options.showTitles);
          if (this.stage) setTitleVisibility(this.stage, this.options.showTitles);
        });
      });
    const localControls = controls.createDiv({ cls: "stf-local-controls" });
    localControls.createEl("h3", { text: t("Local exploration") });
    this.syncControls.push(() => {
      localControls.hidden = !this.local;
    });
    new Setting(localControls)
      .setName(t("Follow active note"))
      .addToggle((toggle) => {
        toggle
          .setValue(this.options.follow)
          .onChange((follow) => this.updateOptions({ follow }));
        this.syncControls.push(() => {
          toggle.setValue(this.options.follow);
        });
      });
    const depthLabel = localControls.createEl("p", { cls: "stf-panel-hint" });
    this.syncControls.push(() => {
      depthLabel.setText(
        this.options.depth === 0
          ? t("Depth 0 · Center note only")
          : `${t("Depth")} ${this.options.depth} · ${t("Steps from the center note")}`,
      );
    });
    new Setting(localControls).setName(t("Link depth")).addSlider((slider) => {
      slider
        .setLimits(0, 20, 1)
        .setValue(this.options.depth)
        .setDynamicTooltip()
        .onChange((value) => {
          this.updateOptions({ depth: value });
        });
      this.syncControls.push(() => {
        slider.setValue(this.options.depth);
      });
    });
    new Setting(localControls)
      .setName(t("Link direction"))
      .addDropdown((dropdown) => {
        dropdown
          .addOptions({ both: t("Both"), incoming: t("Incoming"), outgoing: t("Outgoing") })
          .setValue(this.options.direction)
          .onChange((value) => {
            this.updateOptions({ direction: value as Settings["direction"] });
          });
        this.syncControls.push(() => {
          dropdown.setValue(this.options.direction);
        });
      });
    const details = sidebar.createEl("details", { cls: "stf-text" });
    details.open = true;
    details.createEl("summary", { text: t("Note list") });
    details.createEl("p", {
      cls: "stf-panel-hint",
      text: t("Click a title or press Enter to open a note."),
    });
    this.text = details.createEl("ul", {
      cls: "stf-note-list",
      attr: { "aria-label": t("Notes and nodes in this graph") },
    });
    this.registerDomEvent(details, "toggle", () => {
      if (details.open) this.renderText();
    });
    const frame = workspace.createDiv({ cls: "stf-atlas-frame" });
    this.stage = frame.createDiv({ cls: "stf-atlas-host" });
    this.loading = new LoadingStatus(frame, this.status);
    this.applyTheme();
    if (!this.plugin.index && this.plugin.ready) this.plugin.job?.request(0);
    this.refresh();
  }
  applyTheme(): void {
    const doc = this.contentEl.ownerDocument ?? null;
    const resolved = applyThemeToElements(
      this.plugin.settings.theme,
      [this.contentEl, this.stage],
      doc,
    );
    const activeSwatch =
      resolved.adaptive?.swatch ??
      (resolved.skin !== "adaptive"
        ? getThemeOption(resolved.skin).swatch
        : undefined);
    this.themeSwitcher?.sync(activeSwatch);
  }
  async onClose(): Promise<void> {
    this.themeSwitcher?.close();
    this.themeSwitcher = undefined;
    this.release();
    this.plugin.closePanel(this);
    this.syncControls = [];
  }
  needsText(): boolean {
    return searchNeedsText(this.options.query);
  }
  private updateOptions(patch: Partial<ViewOptions>): void {
    const previousQuery = this.options.query;
    this.options = normalizeViewOptions({ ...this.options, ...patch });
    this.syncControls.forEach((sync) => sync());
    this.app.workspace.requestSaveLayout();
    // Re-read text for any view that needs it; do not persist bodies in workspace state.
    if (previousQuery !== this.options.query) this.refreshQuery();
    else this.refresh();
  }
  private refreshQuery(): void {
    this.mounted?.stopPlay?.();
    this.layoutAbort?.abort();
    this.layoutAbort = undefined;
    this.rendered = "";
    this.loading?.stop();
    this.status?.setText(t("Updating filters…"));
    this.plugin.refresh(80);
  }
  invalidateLayout(): void {
    this.mounted?.stopPlay?.();
    this.rendered = "";
    this.layoutAbort?.abort();
  }
  release(): void {
    this.layoutAbort?.abort();
    this.layoutAbort = undefined;
    this.loading?.stop();
    this.mounted?.dispose();
    this.mounted = undefined;
    this.rendered = "";
  }
  rename(oldPath: string, newPath: string): void {
    if (
      this.centerPath === oldPath ||
      this.centerPath.startsWith(`${oldPath}/`)
    ) {
      this.centerPath = newPath + this.centerPath.slice(oldPath.length);
      this.app.workspace.requestSaveLayout();
    }
  }
  follow(path: string): void {
    if (this.local && this.options.follow && this.centerPath !== path) {
      this.centerPath = path;
      this.refresh();
      this.app.workspace.requestSaveLayout();
    }
  }
  showError(): void {
    if (this.plugin.ready && this.plugin.error && this.stage) {
      this.layoutAbort?.abort();
      this.rendered = "";
      this.loading?.fail(this.plugin.error);
      return;
    }
    this.status?.setText(this.plugin.error);
  }
  private projection(): NetworkData | undefined {
    const index = this.plugin.index;
    if (!index) return;
    const matches = compileSearch(this.options.query);
    const excluded = this.plugin.settings.exclusions.map((query) =>
      compileSearch(query),
    );
    const center = this.local
      ? (this.plugin.ids.paths[this.centerPath] ?? "missing-center")
      : undefined;
    return projectGraph(
      index,
      this.options,
      (entry) => matches(entry) && !excluded.some((test) => test(entry)),
      center,
    );
  }
  refresh(_topologyChanged = true): void {
    this.syncControls.forEach((sync) => sync());
    if (!this.stage || !this.plugin.ready || !this.plugin.index) {
      this.showError();
      return;
    }
    try {
      const graph = this.projection()!;
      const groupTests = this.plugin.settings.groups
        .filter((g) => g.query.trim())
        .map((g) => ({ ...g, test: compileSearch(g.query) }));
      const colors = Object.create(null) as Record<string, string>;
      for (const node of graph.nodes) {
        const entry = this.plugin.index.entries.get(node.id);
        const group = entry && groupTests.find((g) => g.test(entry));
        if (group) colors[node.id] = group.color;
      }
      const fingerprint = JSON.stringify([graph, colors]);
      // A folder rename can preserve IDs, labels and graph geometry.
      if (fingerprint === this.rendered && this.listRevision !== this.plugin.ids.revision) {
        if (this.text?.parentElement?.hasAttribute("open")) this.renderText(graph);
      }
      if (fingerprint === this.rendered) return;
      this.mounted?.stopPlay?.();
      this.rendered = fingerprint;
      if (!graph.nodes.length) {
        this.release();
        this.status?.setText(graphCounts(0, 0));
        this.stage.setText(t("No nodes in this graph. Adjust the filters or select a note."));
      } else {
        this.layoutAbort?.abort();
        const controller = new AbortController();
        this.layoutAbort = controller;
        this.loading?.begin(graph.nodes.length, graph.edges.length, Boolean(this.mounted));
        void this.plugin.runtime
          .prepare(graph, controller.signal,
            !this.local && !this.options.query.trim() && this.plugin.settings.cacheLayout
              ? this.plugin.layoutCache : undefined,
            (phase) => this.loading?.setPhase(phase),
          )
          .then(async (prepared) => {
            if (controller.signal.aborted || !this.stage) return;
            this.loading?.setPhase("display");
            await afterLoadingPaint(this.stage, controller.signal);
            if (controller.signal.aborted || !this.stage) return;
            if (this.mounted) this.mounted.update(graph, prepared.seed, colors);
            else {
              this.stage.empty();
              this.mounted = this.plugin.runtime.mount(
                this.stage,
                graph,
                prepared,
                colors,
                (node, event) => {
                  this.plugin.runAction(() => this.openNode(node.id, event));
                },
                (node, event) => this.contextMenu(node, event),
                (id) => this.plugin.index?.entries.get(id)?.markdown === true,
              );
            }
            if (!this.options.showTitles) setTitleVisibility(this.stage, false);
            watchAtlasReady(this.stage, controller.signal, () => {
              // A restored panel may start hidden before Atlas creates its labels.
              if (this.stage) setTitleVisibility(this.stage, this.options.showTitles);
              this.loading?.stop();
              this.status?.setText(
                graphCounts(graph.nodes.length, graph.edges.length),
              );
            });
          })
          .catch((error) => {
            if (!controller.signal.aborted) {
              this.rendered = "";
              this.loading?.fail(
                error instanceof Error ? error.message : t("Could not prepare the graph. Try again."),
              );
            }
          });
      }
      if (this.text?.parentElement?.hasAttribute("open")) this.renderText(graph);
    } catch (error) {
      this.rendered = "";
      this.layoutAbort?.abort();
      this.loading?.fail(
        error instanceof Error ? error.message : t("Could not display the graph"),
      );
    }
  }
  private renderText(current?: NetworkData): void {
    if (!this.text || this.text.parentElement?.parentElement?.hidden) return;
    this.text.empty();
    this.listRevision = this.plugin.ids.revision;
    try {
      const graph = current ?? this.projection();
      if (!graph) return;
      if (!graph.nodes.length)
        this.text.createEl("li", {
          cls: "stf-list-empty",
          text: t("No matching nodes. Adjust the search or filters."),
        });
      // Text fallback never truncates the knowledge network.
      for (const node of graph.nodes) {
        const target = this.plugin.index?.targets.get(node.id);
        const context =
          target?.kind === "file"
            ? target.path
            : target?.kind === "tag"
              ? t("Tag · ") + target.tag
              : target?.kind === "unresolved"
                ? t("Unresolved · ") + `${target.source} → ${target.link}`
                : t("Node");
        const row = this.text.createEl("li");
        const button = row.createEl("button", {
          cls: "stf-note-link",
          attr: {
            type: "button",
            title: context,
            "aria-label": `${node.label} · ${context}`,
          },
        });
        button.createSpan({ cls: "stf-note-title", text: node.label });
        button.createSpan({ cls: "stf-note-path", text: context });
        button.addEventListener("click", (event) => {
          this.plugin.runAction(() => this.openNode(node.id, event));
        });
        button.addEventListener("contextmenu", (event) => {
          event.preventDefault();
          this.contextMenu(node, event);
        });
        button.addEventListener("keydown", (event) => {
          if (event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey)) {
            event.preventDefault();
            event.stopPropagation();
            this.contextMenu(node, event, button);
          }
        });
      }
    } catch (error) {
      this.text.setText(error instanceof Error ? error.message : t("Note list unavailable"));
    }
  }
  private contextMenu(
    node: NetworkNode,
    event: MouseEvent | KeyboardEvent,
    anchor?: HTMLElement,
  ): void {
    const target = this.plugin.index?.targets.get(node.id);
    if (!target) return;
    const menu = new Menu();
    menu.addItem((item) =>
      item.setTitle(target.kind === "tag" ? t("Filter by this tag") : target.kind === "unresolved" ? t("Open unresolved link…") : t("Open note")).onClick(() => {
        this.plugin.runAction(() => this.openNode(node.id, event));
      }),
    );
    if (target.kind === "file") {
      menu.addItem((item) =>
        item.setTitle(t("Explore local graph here")).onClick(() => {
          this.local = true;
          this.centerPath = target.path;
          this.refresh();
          this.app.workspace.requestSaveLayout();
        }),
      );
      const file = this.app.vault.getAbstractFileByPath(target.path);
      if (file instanceof TFile)
        this.app.workspace.trigger("file-menu", menu, file, VIEW, this.leaf);
    }
    if (anchor) {
      const bounds = anchor.getBoundingClientRect();
      menu.showAtPosition({ x: bounds.left, y: bounds.bottom }, anchor.ownerDocument);
    } else menu.showAtMouseEvent(event as MouseEvent);
  }
  private async openNode(
    id: string,
    event: MouseEvent | KeyboardEvent,
  ): Promise<void> {
    this.mounted?.stopPlay?.();
    const target = this.plugin.index?.targets.get(id);
    if (!target) return;
    if (target.kind === "tag") {
      this.updateOptions({ query: `tag:${target.tag}` });
      return;
    }
    if (target.kind === "unresolved") {
      new MissingNoteModal(this.app, target, () => {
        this.plugin.runAction(() => this.app.workspace.openLinkText(
          target.link,
          target.source,
          Keymap.isModEvent(event) || "tab",
        ));
      }).open();
      return;
    }
    const file = this.app.vault.getAbstractFileByPath(target.path);
    if (!(file instanceof TFile)) {
      new Notice(t("The note moved or was deleted. Updating the graph."));
      this.plugin.refresh();
      return;
    }
    const modifier = Keymap.isModEvent(event);
    if (modifier) {
      await this.app.workspace.getLeaf(modifier).openFile(file);
      return;
    }
    let readerExists = false;
    this.app.workspace.iterateAllLeaves((leaf) => {
      if (leaf === this.reader) readerExists = true;
    });
    if (!this.reader || !readerExists)
      this.reader = this.app.workspace.getLeaf("tab");
    await this.reader.openFile(file);
    await this.app.workspace.revealLeaf(this.reader);
  }
}

class MissingNoteModal extends Modal {
  constructor(
    app: App,
    private target: Extract<Target, { kind: "unresolved" }>,
    private openTarget: () => void,
  ) {
    super(app);
  }
  onOpen(): void {
    this.titleEl.setText(t("Unresolved link"));
    this.contentEl.createEl("p", {
      text: this.target.link + t(" does not exist. Obsidian will open or create the note at the original link location."),
    });
    new Setting(this.contentEl)
      .addButton((button) =>
        button.setButtonText(t("Open or create note")).onClick(() => {
          this.close();
          this.openTarget();
        }),
      )
      .addButton((button) =>
        button.setButtonText(t("Cancel")).onClick(() => this.close()),
      );
  }
  onClose(): void {
    this.contentEl.empty();
  }
}
class ForestSettings extends PluginSettingTab {
  constructor(
    app: App,
    private plugin: ForestPlugin,
  ) {
    super(app, plugin);
  }
  display(): void {
    // Legacy fallback; 1.13+ bypasses display() and renders the definitions.
    this.renderLegacySettings();
  }
  private refreshSettings(): void {
    if (requireApiVersion("1.13.0")) {
      this.update();
    } else {
      this.renderLegacySettings();
    }
  }
  private renderLegacySettings(): void {
    this.containerEl.empty();
    for (const definition of this.getSettingDefinitions()) {
      const row = new Setting(this.containerEl).setName(definition.name);
      if (definition.desc) row.setDesc(definition.desc);
      definition.render(row);
    }
  }
  getSettingDefinitions(): Array<{
    name: string;
    desc?: string;
    render: (row: Setting) => void;
  }> {
    // Render callbacks preserve our nested data envelope and refresh semantics.
    // Do not use automatic setting writes: data.json also contains identities.
    return [
      {
        name: t("Plugin language"),
        desc: t("Reload the plugin to apply the language. Your notes stay unchanged."),
        render: (row) => {
          row.addDropdown((dropdown) => dropdown
            .addOptions({ en: "English", zh: "简体中文" })
            .setValue(this.plugin.settings.language)
            .onChange(async (value) => {
              if (value !== "en" && value !== "zh") return;
              this.plugin.settings.language = value;
              await this.plugin.persist();
              new Notice(t("Reload the plugin to change the language."));
            }));
        },
      },
      {
        name: t("Graph theme"),
        desc: t("Default theme for graph panels and exports. You can also switch themes from the graph toolbar."),
        render: (row) => {
          const options = Object.fromEntries(
            THEME_OPTIONS.map((item) => [item.id, item.label()]),
          );
          row.addDropdown((dropdown) =>
            dropdown
              .addOptions(options)
              .setValue(this.plugin.settings.theme)
              .onChange(async (value) => {
                await this.plugin.setTheme(normalizeThemePreference(value));
              }),
          );
        },
      },
      {
        name: t("Privacy and offline use"),
        desc: t("Atlas reads notes only on this device. See the plugin README for a comparison with the built-in graph."),
        render: () => {},
      },
      {
        name: t("Reuse global layout after restart"),
        desc: t("Keep one large layout locally for this vault. Changes trigger a recalculation. No titles or note text are cached. Turn off to clear the layout."),
        render: (row) => {
          row.addToggle((toggle) => toggle.setValue(this.plugin.settings.cacheLayout)
            .onChange(async (value) => {
              this.plugin.settings.cacheLayout = value;
              if (!value && !this.plugin.layoutCache.clear())
                new Notice(t("Layout reuse is off, but the cache could not be cleared."));
              await this.plugin.persist();
            }));
        },
      },
      {
        name: t("Exclusions"),
        desc: t("Enter one search per line. Add exclusions here even if you already set them in Obsidian."),
        render: (row) => {
          row.addTextArea((area) =>
            area.setValue(this.plugin.settings.exclusions.join("\n"))
              .onChange(async (value) => {
                this.plugin.settings.exclusions = value
                  .split("\n")
                  .map((x) => x.trim())
                  .filter(Boolean);
                await this.plugin.persist();
                this.plugin.refresh();
              }),
          );
        },
      },
      {
        name: t("Color groups (first match wins)"),
        render: (row) => { row.setHeading(); },
      },
      ...this.plugin.settings.groups.map((group, index) => ({
        name: `${t("Group")} ${index + 1}`,
        render: (row: Setting) => {
          row.addText((text) =>
            text.setPlaceholder(t("Example: tag:learning"))
              .setValue(group.query)
              .onChange(async (value) => {
                group.query = value;
                await this.plugin.persist();
                this.plugin.refresh();
              }),
          ).addColorPicker((picker) =>
            picker.setValue(group.color).onChange(async (value) => {
              group.color = value;
              await this.plugin.persist();
              this.plugin.refresh();
            }),
          ).addButton((button) =>
            button.setButtonText(t("Remove")).onClick(async () => {
              this.plugin.settings.groups.splice(index, 1);
              await this.plugin.persist();
              this.plugin.refresh();
              this.refreshSettings();
            }),
          );
        },
      })),
      {
        name: t("Add color group"),
        render: (row) => {
          row.addButton((button) =>
            button.setButtonText(t("Add color group")).onClick(async () => {
              this.plugin.settings.groups.push({ query: "", color: "#92b0c8" });
              await this.plugin.persist();
              this.refreshSettings();
            }),
          );
        },
      },
      {
        name: t("Reset plugin settings"),
        desc: t("Reset exclusions, color groups and defaults for new panels. Open panels keep their filters."),
        render: (row) => {
          row.addButton((button) =>
            button.setButtonText(t("Reset")).onClick(async () => {
              this.plugin.settings = normalizeSettings({ ...DEFAULTS, language: this.plugin.settings.language });
              this.plugin.applyTheme();
              await this.plugin.persist();
              this.plugin.refresh();
              this.refreshSettings();
            }),
          );
        },
      },
    ];
  }
}
