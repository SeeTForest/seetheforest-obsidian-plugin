// Real browser/Worker/Wasm check. It does not claim native Obsidian acceptance.
import assert from "node:assert/strict";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import { createServer } from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { verifyAtlas, verifyHostApi, hash } from "./atlas-verification.mjs";
const root = fileURLToPath(new URL("../", import.meta.url));
const output = path.join(root, "artifacts/validation/network-browser");
await mkdir(output, { recursive: true });
const lock = JSON.parse(
  await readFile(path.join(root, "vendor/atlas.lock.json")),
);
const verified = await verifyAtlas(
  ...["atlas.tgz", "atlas.sig", "atlas-public.pem"].map((n) =>
    path.join(root, "vendor", n),
  ),
  lock,
);
verifyHostApi(verified);
for (const [name, digest] of Object.entries(verified.protection.files))
  assert.equal(
    hash(
      await readFile(path.join(root, "node_modules/@seetheforest/atlas", name)),
    ),
    digest,
  );
const names = Object.keys(verified.protection.files);
const layout = await build({
  absWorkingDir: root,
  entryPoints: ["src/layout.worker.ts"],
  write: false,
  bundle: true,
  platform: "browser",
  format: "iife",
  conditions: ["browser"],
  minify: true,
});
const assets = {
  worker: verified
    .read(names.find((n) => /physics\.worker.*\.js$/.test(n)))
    .toString("base64"),
  wasm: verified
    .read(names.find((n) => n.endsWith(".wasm")))
    .toString("base64"),
  layout: Buffer.from(layout.outputFiles[0].contents).toString("base64"),
};
const contents = `import {AtlasRuntime} from './src/atlas-adapter';
import {networkFixture} from './tests/fixtures/network';
// Obsidian provides owner-window element factories in desktop and popout views.
window.createEl=tag=>document.createElement(tag);
window.graph=networkFixture(); window.runtime=new AtlasRuntime(); await window.runtime.load();
window.prepared=await window.runtime.prepare(window.graph,new AbortController().signal);
window.mounted=window.runtime.mount(document.getElementById('stage'),window.graph,window.prepared,{},
 (node,event)=>window.opened={id:node.id,ctrlKey:event.ctrlKey}, node=>window.context=node.id);
window.ready=true;`;
const bundled = await build({
  absWorkingDir: root,
  stdin: { contents, resolveDir: root, sourcefile: "fixture.ts", loader: "ts" },
  write: false,
  bundle: true,
  platform: "browser",
  format: "esm",
  conditions: ["browser"],
  minify: true,
  define: { __ATLAS_ASSETS__: JSON.stringify(assets) },
  loader: { ".css": "empty" },
});
const css =
  verified.read("styles.css").toString() +
  "\n" +
  (await readFile(path.join(root, "styles.css"), "utf8"));
const html =
  '<html lang="zh"><meta charset="utf-8"><link rel="stylesheet" href="styles.css"><style>html,body{margin:0;height:100%;background:#090d12}#stage{width:100%;height:100vh;border-radius:0}button{font:inherit}</style><div id="stage" class="stf-atlas-host"></div><script type="module" src="main.js"></script></html>';
const server = createServer((req, res) => {
  const name = new URL(req.url, "http://localhost").pathname;
  const item = {
    "/": ["text/html", html],
    "/main.js": ["text/javascript", bundled.outputFiles[0].contents],
    "/styles.css": ["text/css", css],
  }[name];
  if (!item) return res.writeHead(404).end();
  res.setHeader("Content-Type", item[0]);
  res.end(item[1]);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const browser = await chromium.launch(
  process.env.CHROMIUM_PATH
    ? { executablePath: process.env.CHROMIUM_PATH, headless: true }
    : { channel: "msedge", headless: true },
);
const report = {
  atlas: lock.version,
  sourceCommit: verified.protection.sourceCommit,
  realObsidian: false,
  views: [],
};
try {
  const expected = JSON.parse(
    await readFile(path.join(root, "tests/fixtures/network-v1-layout.json")),
  );
  for (const viewport of [
    { width: 1200, height: 800 },
    { width: 800, height: 650 },
  ]) {
    const page = await browser.newPage({ viewport, reducedMotion: "reduce" });
    const errors = [];
    const external = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/*", (route) => {
      if (!route.request().url().startsWith("http://127.0.0.1:")) {
        external.push(route.request().url());
        return route.abort();
      }
      return route.continue();
    });
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForFunction(() => window.ready);
    await page.waitForSelector('[data-physics-ready="true"]');
    assert.deepEqual(
      await page.evaluate(() => window.prepared.seed),
      expected.seed,
      "Exact v1 layout, including radii/scores/order",
    );
    await page.waitForTimeout(500);
    await page.screenshot({
      path: path.join(output, `${viewport.width}-default.png`),
    });
    // Map the public label's world coordinates through the observed viewport.
    const point = await page
      .locator('[data-physics-node="note:14"]')
      .evaluate((el) => {
        const graph = el.closest("[data-physics-component]");
        const rect = graph.getBoundingClientRect();
        const scale = Math.min(rect.width / 1000, rect.height / 700);
        return {
          x:
            rect.left +
            (rect.width - 1000 * scale) / 2 +
            Number(el.dataset.worldX) * scale,
          y:
            rect.top +
            (rect.height - 700 * scale) / 2 +
            Number(el.dataset.worldY) * scale,
        };
      });
    await page.mouse.move(point.x, point.y);
    await page.waitForSelector(".stf-network-preview:not([hidden])");
    await page.screenshot({
      path: path.join(output, `${viewport.width}-hover.png`),
    });
    await page.mouse.click(point.x, point.y);
    await page.waitForSelector(".atlas-inspector");
    assert.equal(await page.evaluate(() => window.opened), undefined);
    await page.waitForTimeout(500);
    await page.screenshot({
      path: path.join(output, `${viewport.width}-selected.png`),
    });
    await page
      .locator(".atlas-inspector__primary")
      .click({ modifiers: ["Control"] });
    assert.deepEqual(await page.evaluate(() => window.opened), {
      id: "note:14",
      ctrlKey: true,
    });
    await page.locator(".atlas-inspector__close").click();
    await page.locator('[data-edge-visibility-mode="none"]').click();
    assert.equal(
      await page
        .locator('[data-edge-visibility-mode="none"]')
        .getAttribute("aria-pressed"),
      "true",
    );
    await page.locator('[data-edge-visibility-mode="all"]').click();
    await page.locator('[data-physics-node="note:14"]').focus();
    await page.keyboard.press("Enter");
    await page.waitForSelector(".atlas-inspector");
    await page.keyboard.press("Escape");
    assert.equal(await page.locator(".atlas-inspector").count(), 0);
    await page.evaluate(
      () => (document.getElementById("stage").dataset.showTitles = "false"),
    );
    assert.equal(
      await page
        .locator('[data-physics-node="note:14"]')
        .evaluate((el) => getComputedStyle(el).visibility),
      "hidden",
    );
    await page.evaluate(
      () => (document.getElementById("stage").dataset.showTitles = "true"),
    );
    // Normal motion: real drag, release, pan/zoom and assembly on the signed engine.
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.reload();
    await page.waitForSelector('[data-physics-ready="true"]');
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    await page.mouse.move(point.x + 55, point.y + 20, { steps: 12 });
    await page.waitForFunction(
      () =>
        document.querySelector("[data-physics-component]")?.dataset
          .physicsState === "dragging",
    );
    await page.mouse.up();
    await page.waitForFunction(
      () =>
        document.querySelector("[data-physics-component]")?.dataset
          .physicsState === "rest",
      {},
      { timeout: 45000 },
    );
    await page.mouse.move(40, viewport.height / 2);
    await page.mouse.wheel(0, -160);
    await page.waitForTimeout(300);
    await page.getByRole("button", { name: "观看生成", exact: true }).click();
    await page.waitForFunction(() =>
      document.querySelector('[data-assembly-state="playing"]'),
    );
    await page.getByRole("button", { name: "停止生成", exact: true }).click();
    await page.reload();
    await page.waitForSelector('[data-physics-ready="true"]');
    await page.waitForTimeout(500);
    const dock = page.locator(".stf-play");
    const click = (name) => dock.getByRole("button", { name, exact: true }).click();
    const sweep = async () => {
      for (const y of [0.45, 0.55, 0.35, 0.65]) {
        await page.mouse.move(viewport.width * 0.26, viewport.height * y);
        await page.mouse.move(viewport.width * 0.74, viewport.height * y, { steps: 20 });
        if (await dock.locator(".stf-play-star").isVisible()) break;
      }
      await dock.locator(".stf-play-star").waitFor({state:"visible", timeout:5000});
    };
    assert.equal(await page.locator("[data-play-mode]").count(), 0);
    await click("黑洞吸星");
    await page.waitForSelector('[data-play-mode="black-hole"]');
    await click("音效关");
    await sweep();
    await page.screenshot({path:path.join(output, viewport.width+"-black-hole.png")});
    await click("戳泡泡");
    await page.waitForSelector('[data-play-mode="urchin"]');
    assert.ok(await dock.locator(".stf-play-star").isHidden());
    await sweep();
    await click("恢复星星");
    await page.waitForTimeout(350);
    assert.ok(await dock.locator(".stf-play-star").isHidden());
    await sweep();
    const discovery = dock.locator(".stf-play-star");
    const title = (await discovery.textContent()).replace("首星 · ", "");
    await discovery.click();
    await page.waitForSelector(".atlas-inspector");
    assert.equal(await page.locator(".atlas-inspector h3").textContent(), title);
    assert.equal(await page.evaluate(() => window.opened), undefined);
    assert.equal(await page.locator("[data-play-mode]").count(), 0);
    await page.locator(".atlas-inspector__primary").click();
    assert.ok((await page.evaluate(() => window.opened.id)).startsWith("note:"));
    await page.locator(".atlas-inspector__close").click();
    await click("黑洞吸星");
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("[data-play-mode]").count(), 0);
    await click("戳泡泡");
    await page.evaluate(() => window.mounted.update(window.graph, window.prepared.seed, {}));
    assert.equal(await page.locator("[data-play-mode]").count(), 0);
    await page.evaluate(() => {
      window.mounted.dispose();
      window.runtime.dispose();
    });
    assert.equal(await page.locator("canvas").count(), 0);
    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
    report.views.push({
      viewport,
      layoutExact: true,
      hover: true,
      selection: true,
      reading: true,
      keyboard: true,
      dragAndSettle: true,
      assembly: true,
      playAndRestore: true, firstStarReading: true,
      externalRequests: 0,
      pageErrors: 0,
    });
    await page.close();
  }
  await writeFile(
    path.join(output, "report.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close();
  server.close();
}
