// Actual built bundle in Chromium, synthetic Obsidian events and in-memory I/O.
import { chromium } from "playwright-core";
import { mkdir, readFile, writeFile, stat } from "node:fs/promises";
import {
  verifyRuntimeDirectory,
  COMMUNITY_FILES,
} from "./package-validation.mjs";
import assert from "node:assert/strict";
import path from "node:path";

const base = process.argv[2] || "dist";
const dir = path.join(base, "seetheforest-atlas");
const integrity = JSON.parse(
  await readFile(
    path.join(base === "dist" ? "outputs" : base, "package-integrity.json"),
  ),
);
await verifyRuntimeDirectory(dir, integrity);
const bytes = (
  await Promise.all(
    COMMUNITY_FILES.map(async (f) => (await stat(path.join(dir, f))).size),
  )
).reduce((a, b) => a + b);
const browser = await chromium.launch(
  process.env.CHROMIUM_PATH
    ? { executablePath: process.env.CHROMIUM_PATH }
    : { channel: "msedge" },
);
const samples = [];
const size = Number(process.env.ATLAS_BENCH_SIZE || 4096);
try {
  for (let iteration = 0; iteration < 3; iteration++) {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 800 },
      reducedMotion: "reduce",
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/*", (route) =>
      route.request().url() === "http://127.0.0.1/"
        ? route.fulfill({
            contentType: "text/html",
            body: "<!DOCTYPE html><body style='margin:0;background:#090d12'>",
          })
        : route.abort(),
    );
    await page.goto("http://127.0.0.1/");
    await page.addStyleTag({ path: path.join(dir, "styles.css") });
    await page.evaluate((size) => {
      window.createEl = (tag) => document.createElement(tag);
      const proto = HTMLElement.prototype;
      proto.createEl = function (tag, opts = {}) {
        const el = document.createElement(tag);
        el.className = opts.cls || "";
        if (opts.text) el.textContent = opts.text;
        for (const [key, value] of Object.entries(opts.attr || {}))
          el.setAttribute(key, value);
        this.append(el);
        return el;
      };
      proto.createDiv = function (opts) {
        return this.createEl("div", opts);
      };
      proto.createSpan = function (opts) {
        return this.createEl("span", opts);
      };
      proto.empty = function () {
        this.replaceChildren();
      };
      proto.setText = function (t) {
        this.textContent = t;
      };
      proto.addClass = function (c) {
        this.classList.add(c);
      };
      const files = Array.from({ length: size }, (_, i) => ({
        path: "D" + (i % 8) + "/" + i + ".md",
        extension: "md",
        basename: String(i),
        stat: { mtime: 1, size: 64 },
      }));
      const resolvedLinks = Object.fromEntries(
        files
          .slice(1)
          .map((file, i) => [
            file.path,
            { [files[Math.floor(i / 3)].path]: 1 },
          ]),
      );
      const handlers = {},
        leaves = [],
        data = { calls: 0, reads: 0, writes: 0, saved: 0, scans: 0 };
      const on = (name, fn) => {
        handlers[name] = fn;
      };
      const app = {
        workspace: {
          on,
          onLayoutReady: (fn) => (window.layout = fn),
          getLeavesOfType: () => leaves,
          requestSaveLayout() {},
        },
        vault: {
          on,
          getFiles() {
            data.scans++;
            return files;
          },
          cachedRead: async (file) => {
            data.reads++;
            return "sample " + file.stat.mtime;
          },
        },
        metadataCache: {
          on,
          getFileCache() {
            data.calls++;
            return {};
          },
          resolvedLinks,
          unresolvedLinks: {},
        },
      };
      class Plugin {
        app = app;
        async loadData() {
          return {
            identities: Object.fromEntries(
              files.map((f, i) => [f.path, "note:" + i]),
            ),
          };
        }
        async saveData(value) {
          data.writes++;
          data.saved = JSON.stringify(value).length;
        }
        registerView(_, factory) {
          this.factory = factory;
        }
        register() {}
        registerEvent() {}
        addRibbonIcon() {}
        addCommand() {}
        addSettingTab() {}
      }
      class ItemView {
        app = app;
        contentEl = document.body.createDiv();
        constructor() {
          this.contentEl.style.height = "760px";
        }
        async setState() {}
        registerDomEvent(el, name, callback) {
          el.addEventListener(name, callback);
        }
      }
      class Setting {
        setName() {
          return this;
        }
        setDesc() {
          return this;
        }
        addSlider() {}
        addDropdown() {}
        addToggle() {}
      }
      window.module = { exports: {} };
      window.exports = window.module.exports;
      window.require = () => ({
        Plugin,
        ItemView,
        Setting,
        PluginSettingTab: class {},
        Modal: class {},
        getAllTags: () => [],
      });
      Object.assign(window, { app, leaves, files, handlers, data });
    }, size);
    await page.addScriptTag({ path: path.join(dir, "main.js") });
    const result = await page.evaluate(async () => {
      const wait = async (fn) => {
        const start = performance.now();
        while (!fn()) {
          if (performance.now() - start > 90000)
            throw Error(
              "Benchmark timed out: " +
                document.querySelector(".stf-status")?.textContent,
            );
          await new Promise((r) => setTimeout(r, 10));
        }
      };
      const start = performance.now();
      const plugin = new window.module.exports.default(window.app);
      await plugin.onload();
      window.layout();
      const loadMs = performance.now() - start;
      async function open() {
        const leaf = { app: window.app };
        const view = (leaf.view = plugin.factory(leaf));
        window.leaves.push(leaf);
        await view.onOpen();
        await view.setState({}, {});
        await wait(() =>
          view.contentEl.querySelector('[data-physics-ready="true"] canvas'),
        );
        return view;
      }
      const first = await open();
      const coldMs = performance.now() - start;
      const warm = performance.now();
      const second = await open();
      const warmMs = performance.now() - warm;
      window.leaves.pop();
      await second.onClose();
      second.contentEl.remove();
      const input = first.contentEl.querySelector("input");
      const query = async (value) => {
        const before = { ...window.data },
          t = performance.now();
        input.value = value;
        input.dispatchEvent(new Event("input"));
        await wait(
          () =>
            window.data.scans > before.scans &&
            plugin.index?.entries.get("note:0")?.text,
        );
        return performance.now() - t;
      };
      const searchMs = await query("content:sample");
      const before = { ...window.data },
        t = performance.now();
      const f = window.files[0];
      f.stat.mtime++;
      window.handlers.modify(f);
      window.handlers.changed(f);
      window.handlers.resolved();
      await wait(
        () => plugin.index?.entries.get("note:0")?.text === "sample 2",
      );
      const changeMs = performance.now() - t;
      const changedReads = window.data.reads - before.reads,
        changedMetadata = window.data.calls - before.calls;
      const nodeCount = plugin.index.graph.nodes.length;
      const edges = plugin.index.graph.edges.length;
      const writes = window.data.writes;
      const cachedLayouts = plugin.runtime.layouts;
      const layoutPayloadBytes = cachedLayouts
        ? new TextEncoder().encode(JSON.stringify([...cachedLayouts])).length
        : 0;
      const cachedBodyChars = Array.from(plugin.index.entries.values()).reduce(
        (sum, e) => sum + (e.text?.length || 0),
        0,
      );
      const settingsBytes = new TextEncoder().encode(
        JSON.stringify({
          schemaVersion: 1,
          settings: plugin.settings,
          identities: plugin.ids.paths,
        }),
      ).length;
      window.leaves.pop();
      await first.onClose();
      if (cachedLayouts && (plugin.index || plugin.entries.size))
        throw Error("The last view retained the note index");
      plugin.onunload();
      if (cachedLayouts?.size) throw Error("Layout cache survived unload");
      return {
        loadMs,
        coldMs,
        warmMs,
        searchMs,
        changeMs,
        changedReads,
        changedMetadata,
        nodeCount,
        edges,
        writes,
        settingsBytes,
        layoutPayloadBytes,
        cachedBodyChars,
      };
    });
    assert.deepEqual(errors, []);
    assert.equal(result.nodeCount, size);
    assert.equal(result.edges, size - 1);
    if (result.layoutPayloadBytes > 0) {
      assert.equal(result.changedReads, 1);
      assert.equal(result.changedMetadata, 1);
      assert.equal(result.writes, 0);
    }
    samples.push(result);
    console.log(result);
    await page.close();
  }
  const medians = Object.fromEntries(
    Object.keys(samples[0]).map((k) => [
      k,
      Number(
        samples
          .map((s) => s[k])
          .sort((a, b) => a - b)[1]
          .toFixed(1),
      ),
    ]),
  );
  const report = {
    version: integrity.version,
    atlas: integrity.atlas,
    bytes,
    browser: browser.version(),
    size,
    samples,
    medians,
    scope:
      "Synthetic host, stable IDs, load to physics-ready, second panel, one text edit incl. debounce. No real Vault I/O.",
  };
  await mkdir("artifacts/validation", { recursive: true });
  await writeFile(
    "artifacts/validation/startup-" +
      integrity.atlas.version +
      "-" +
      size +
      ".json",
    JSON.stringify(report, null, 2),
  );
  console.log(medians);
} finally {
  await browser.close();
}
