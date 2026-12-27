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
const demo = process.argv[2] === "--capture-stills";
const contents = `import {AtlasRuntime} from './src/atlas-adapter';
import {setTitleVisibility} from './src/title-layer';
window.toggleTitles=show=>setTitleVisibility(document.getElementById("stage"),show);
import {networkFixture} from './tests/fixtures/${demo ? "demo-network" : "network"}';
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
  // Test the renderer, not just its imports, without JavaScript string compilation.
  res.setHeader("Content-Security-Policy", "script-src 'self' 'wasm-unsafe-eval'; worker-src blob:");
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
  if (demo) {
    const { capture } = await import("./record-play.mjs");
    await capture(browser, `http://127.0.0.1:${server.address().port}/`, output);
  } else await verifyInteractions();
} finally {
  await browser.close();
  server.close();
}

async function verifyInteractions() {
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
    await page.addInitScript(() => {
      window.cspViolations = [];
      document.addEventListener("securitypolicyviolation", e => window.cspViolations.push(e.blockedURI));
      window.clipboardCalls = [];
      Object.defineProperty(navigator, "clipboard", { value: {
        read() { window.clipboardCalls.push("read"); },
        readText() { window.clipboardCalls.push("readText"); },
        write: async items => {
          window.clipboardCalls.push("write");
          window.testPNG = (await items[0].getType("image/png")).size;
        },
        writeText: async text => { window.clipboardCalls.push("writeText"); window.testLink = text; },
      }});
    });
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
    assert.equal(await page.locator('[data-edge-visibility-mode="none"]').getAttribute("aria-pressed"), "true");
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
    const assembly = page.locator(".atlas-assembly-controls");
    const trail = page.locator(".stf-network-trail");
    assert.ok(await assembly.isHidden());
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
    assert.ok(await assembly.isVisible());
    assert.ok(await trail.isVisible());
    await page.mouse.move(point.x, point.y);
    await page.waitForSelector(".stf-network-preview:not([hidden])");
    assert.ok(await trail.isHidden());
    await page.mouse.move(2, 2);
    await trail.waitFor({state:"visible"});
    await page.locator('[data-edge-visibility-mode="skeleton"]').click();
    assert.equal(await page.locator('[data-edge-visibility-mode="skeleton"]').getAttribute("aria-pressed"), "true");
    await page.locator('[data-edge-visibility-mode="none"]').click();
    assert.equal(
      await page
        .locator('[data-edge-visibility-mode="none"]')
        .getAttribute("aria-pressed"),
      "true",
    );
    await page.locator('[data-edge-visibility-mode="all"]').click();
    const share = page.locator("dialog.stf-share");
    const shareButton = page.getByRole("button", { name: "分享星图" });
    const capture = async (name, filename) => {
      const result = page.waitForEvent("download");
      await share.getByRole("button", { name }).click();
      const download = await result;
      await download.saveAs(path.join(output, filename + path.extname(download.suggestedFilename())));
    };
    await shareButton.click();
    await share.getByText("PNG · 1500 × 1050").waitFor({timeout: 15000});
    assert.equal(await page.locator(".stf-share-render").count(), 0);
    assert.equal(await share.getByRole("checkbox", {name:"添加标题与署名"}).isChecked(), false);
    const photo = share.locator(".stf-share-stage canvas");
    const digest = () => photo.evaluate(c => c.toDataURL());
    const clean = await digest();
    const lines = share.getByRole("checkbox", {name: "显示连线"});
    assert.ok(await lines.isChecked());
    await lines.uncheck();
    await share.getByText("PNG · 1500 × 1050").waitFor({timeout:15000});
    const noLines = await digest();
    assert.ok(noLines !== clean);
    const ink = () => photo.evaluate(c => {
      const data = c.getContext("2d").getImageData(0,0,c.width,c.height).data;
      let pixels = 0;
      for (let i=0; i<data.length; i+=4) if (data[i+2] > 20) pixels++;
      return pixels;
    });
    const starsOnly = await ink();
    assert.ok(starsOnly > 0);
    await capture("保存 PNG", viewport.width+"-no-lines");
    await lines.check();
    assert.ok(await digest() === clean && await ink() > starsOnly);
    assert.equal(await page.locator('[data-edge-visibility-mode="all"]').getAttribute("aria-pressed"), "true");
    // Exercise the real ClipboardItem payload without touching the system clipboard.
    assert.deepEqual(await page.evaluate(() => window.clipboardCalls), []);
    await share.getByText("复制图片").click();
    await share.getByText("图片已复制").waitFor({timeout:5000});
    assert.ok(await page.evaluate(() => window.testPNG > 0));
    await share.getByText("复制体验链接").click();
    await share.getByText("已复制公开星图链接").waitFor({timeout:5000});
    assert.equal(await page.evaluate(() => window.testLink), "https://perrinyong.com/");
    assert.deepEqual(await photo.evaluate(c => [...c.getContext("2d").getImageData(0,0,1,1).data]), [9,13,18,255]);
    await share.getByText("添加标题与署名").click();
    await share.getByPlaceholder("署名（可选）").fill("Atlas demo");
    await share.getByText("节点与关系数").click();
    await share.getByText("今天的日期").click();
    assert.ok(await digest() !== clean);
    assert.doesNotMatch(await share.innerText(), /节点 14|健康|工程/);
    await page.screenshot({path:path.join(output,viewport.width+"-share.png")});
    await capture("保存 PNG", viewport.width+"-card");
    await share.getByText("添加标题与署名").click();
    assert.ok(await digest() === clean);
    await share.getByRole("button", {name:"社交名片"}).click();
    await share.getByText("PNG · 1920 × 1080").waitFor();
    assert.equal(await lines.isChecked(), false);
    const titles = share.getByRole("checkbox", {name:"显示大节点标题"});
    assert.ok(await titles.isChecked());
    await share.getByLabel("昵称").fill("River");
    await share.getByLabel("关注领域").fill("Astronomy, Art, Code");
    await share.getByLabel("主页或联系").fill("example.org");
    const avatar = share.locator('input[type="file"]');
    const png = await page.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 300; c.height = 150;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#ff3300"; ctx.fillRect(0,0,300,150);
      ctx.fillStyle = "#3366ff"; ctx.fillRect(135,0,30,150);
      return c.toDataURL().split(",")[1];
    });
    await avatar.setInputFiles({name:"local.png",mimeType:"image/png",buffer:Buffer.from(png,"base64")});
    await share.getByText("更换头像").waitFor();
    const avatarPixel = () => photo.evaluate(c => [...c.getContext("2d").getImageData(343,371,1,1).data]);
    assert.deepEqual(await avatarPixel(), [51,102,255,255]);
    const crop = share.locator(".stf-avatar-picker canvas");
    await crop.press("ArrowRight");
    await crop.press("ArrowRight");
    await crop.press("ArrowRight");
    assert.deepEqual(await avatarPixel(), [255,51,0,255]);
    await share.getByLabel("头像缩放").press("ArrowRight");
    const withLabels = await digest();
    await titles.uncheck();
    assert.ok(await digest() !== withLabels);
    await titles.check();
    await share.locator("summary").click();
    const first = share.getByLabel("名片标题 1");
    const original = await first.inputValue();
    await first.fill("Edited");
    assert.ok(await digest() !== withLabels);
    await first.fill("");
    assert.ok(await digest() !== withLabels);
    await first.fill(original);
    await share.locator("summary").click();
    assert.ok(await digest() === withLabels);
    await avatar.setInputFiles({name:"broken.png", mimeType:"image/png", buffer:Buffer.from("broken")});
    await share.getByRole("alert").waitFor();
    assert.ok(await digest() === withLabels);
    await page.screenshot({path:path.join(output, viewport.width+"-social.png")});
    await capture("保存 PNG", viewport.width+"-social-landscape");
    await share.getByText("竖版 3∶4").click();
    await share.getByText("PNG · 1500 × 2000").waitFor();
    const tall = await digest();
    await lines.check();
    assert.ok(await digest() !== tall);
    await capture("保存 PNG", viewport.width+"-social-portrait");
    await share.getByText("移除",{exact:true}).click();
    await share.getByText("上传头像").waitFor();
    await share.getByRole("button", {name:"星图",exact:true}).click();
    assert.ok(await digest() === clean);
    assert.ok(await lines.isChecked());
    await page.keyboard.press("Escape");
    await share.waitFor({state:"detached"});
    await shareButton.click();
    await share.getByRole("button", {name:"社交名片"}).click();
    assert.equal(await share.getByLabel("昵称").inputValue(), "");
    assert.ok(await share.getByText("上传头像").isVisible());
    await share.getByText("关闭").click();
    assert.equal(await page.locator("canvas").count(), 1);
    await page.locator('[data-physics-node="note:14"]').focus();
    await page.keyboard.press("Enter");
    await page.waitForSelector(".atlas-inspector");
    await page.keyboard.press("Escape");
    assert.equal(await page.locator(".atlas-inspector").count(), 0);
    const titleLayer = page.locator(".pixi-graph__labels");
    const title = page.locator('[data-physics-node="note:14"]');
    const geometry = () => title.evaluate(el => [el.offsetWidth, el.offsetHeight]);
    const before = await geometry();
    await page.evaluate(() => window.toggleTitles(false));
    assert.equal(await titleLayer.evaluate(el => getComputedStyle(el).opacity), "0");
    assert.ok(await titleLayer.evaluate(el => el.inert));
    assert.ok(await page.locator(".pixi-graph__label, .pixi-graph__annotation")
      .evaluateAll(nodes => nodes.length > 0 && nodes.every(el => el.closest("[inert]"))));
    assert.deepEqual(await geometry(), before);
    await page.mouse.move(2, 2);
    assert.ok(await title.evaluate(el => {
      el.blur();
      el.focus();
      return el.ownerDocument.activeElement !== el;
    }));
    await page.mouse.move(point.x, point.y);
    await page.waitForSelector(".stf-network-preview:not([hidden])");
    await page.evaluate(() => window.toggleTitles(true));
    assert.ok(await titleLayer.evaluate(el => !el.inert && getComputedStyle(el).opacity === "1"));
    await title.focus();
    assert.ok(await title.evaluate(el => el.ownerDocument.activeElement === el));
    assert.deepEqual(await page.evaluate(() => window.clipboardCalls), ["write", "writeText"]);
    assert.deepEqual(await page.evaluate(() => window.cspViolations), []);
    await page.keyboard.press("Enter");
    await page.waitForSelector(".atlas-inspector");
    await page.setViewportSize({width: 500, height: viewport.height});
    await trail.waitFor({state:"hidden"});
    await page.locator(".atlas-inspector__close").click();
    await trail.waitFor({state:"visible"});
    await page.setViewportSize(viewport);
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
    assert.deepEqual(await page.evaluate(() => window.cspViolations), []);
    await page.reload();
    await page.waitForSelector('[data-physics-ready="true"]');
    await page.waitForTimeout(500);
    const dock = page.locator(".stf-play");
    const click = (name) => dock.getByRole("button", { name, exact: true }).click();
    const sweep = async () => {
      // Start with small stars within the initial capture limit. Hover long
      // enough for the engine to digest them instead of racing across a hub.
      const targets = await page.evaluate(() => [...window.prepared.seed]
        .sort((a,b) => a.visualRadius - b.visualRadius).slice(0, 8));
      const scale = Math.min(viewport.width / 1000, viewport.height / 700);
      for (const target of targets) {
        await page.mouse.move(viewport.width / 2 + (target.x - 500) * scale,
          viewport.height / 2 + (target.y - 350) * scale, {steps: 10});
        await page.waitForTimeout(270);
        if (await dock.locator(".stf-play-star").isVisible()) return;
      }
      for (const y of [0.45, 0.55, 0.35, 0.65]) {
        await page.mouse.move(viewport.width * 0.26, viewport.height * y);
        await page.mouse.move(viewport.width * 0.74, viewport.height * y, { steps: 20 });
        if (await dock.locator(".stf-play-star").isVisible()) break;
      }
      if (!(await dock.locator(".stf-play-star").isVisible())) {
        console.log(await dock.innerText(), errors);
        await page.screenshot({path:path.join(output, viewport.width+"-sweep.png")});
      }
      await dock.locator(".stf-play-star").waitFor({state:"visible", timeout:5000});
    };
    assert.equal(await page.locator("[data-play-mode]").count(), 0);
    await page.evaluate(() => {
      const start = OscillatorNode.prototype.start;
      window.playNotes = 0;
      OscillatorNode.prototype.start = function (...args) {
        window.playNotes++;
        return start.apply(this, args);
      };
    });
    await click("黑洞吸星");
    await page.waitForSelector('[data-play-mode="black-hole"]');
    await dock.getByRole("button", {name:"关闭音效"}).waitFor();
    assert.ok(await page.evaluate(() => window.playNotes > 0));
    await click("星海潮汐");
    await click("绒音钢琴");
    await click("暖木水滴");
    assert.equal(await dock.locator(".stf-voices [aria-pressed=true]").textContent(), "暖木水滴");
    await click("关闭音效");
    assert.ok(await dock.locator(".stf-voices").isHidden());
    await click("开启音效");
    await click("录制 8 秒");
    await dock.getByRole("button", { name: /取消录制/ }).click();
    await click("录制 8 秒");
    await sweep();
    const metric = dock.locator(".stf-play-metric");
    await page.waitForFunction(() => document.querySelector(".stf-play-metric")?.title.includes("%"));
    assert.match(await metric.textContent(), /^质量 [1-9]/);
    assert.ok(await page.locator(".stf-play-recent").isVisible());
    assert.ok(await page.evaluate(() => window.playNotes > 4));
    const mass = await metric.textContent();
    const growth = await metric.getAttribute("title");
    await page.screenshot({path:path.join(output, viewport.width+"-black-hole.png")});
    const checkClip = async name => {
      await share.locator("video").waitFor({timeout: 16000});
      await page.waitForFunction(() => document.querySelector("dialog video")?.readyState >= 2);
      assert.ok(await share.locator("video").evaluate(v => v.videoWidth > 0 && v.videoHeight > 0));
      assert.doesNotMatch(await share.innerText(), /首星|节点 \d|健康|工程/);
      await capture("保存短片", viewport.width+"-"+name);
      await page.keyboard.press("Escape");
      await share.waitFor({state:"detached"});
    };
    await checkClip("black-hole");
    await page.evaluate(() => document.getElementById("stage").dataset.showTitles = "false");
    assert.ok(await page.locator(".stf-play-recent").isHidden());
    await page.evaluate(() => document.getElementById("stage").dataset.showTitles = "true");
    await click("刺刺球");
    await page.waitForSelector('[data-play-mode="urchin"]');
    await click("录制 8 秒");
    assert.ok(await dock.locator(".stf-play-star").isHidden());
    await page.evaluate(() => {
      const bar = document.querySelector(".stf-play progress");
      window.charge = [];
      new MutationObserver(() => {
        if (!bar.hidden) window.charge.push([bar.value, bar.max, bar.dataset.ready]);
      }).observe(bar, { attributes: true });
    });
    await sweep();
    const reserve = dock.locator("progress");
    await reserve.waitFor({ state: "visible", timeout: 5000 });
    assert.ok(await reserve.evaluate(el => el.max > 0 && el.value <= el.max));
    assert.ok(await page.locator(".stf-play-recent").isHidden());
    for (let i = 0; i < 10; i++) {
      await page.mouse.move(viewport.width * (i % 2 ? 0.74 : 0.26),
        viewport.height * (0.33 + 0.04 * i), {steps: 12});
      if (await reserve.evaluate(el => el.max >= 10)) break;
    }
    const power = await page.evaluate(() => window.charge);
    assert.ok(power.some(([n, max]) => n < max), "collisions consume energy");
    assert.ok(power.some(([, max]) => max > 8), "successful hits grow capacity");
    await page.screenshot({path:path.join(output, viewport.width+"-urchin.png")});
    await checkClip("urchin");
    await page.mouse.move(6, viewport.height - 8);
    await page.waitForFunction(() => {
      const bar = document.querySelector(".stf-play progress");
      return bar?.dataset.ready === "true" && bar.value === bar.max;
    }, undefined, { timeout: 6500 });
    const capacity = await reserve.evaluate(el => el.max);
    await dock.getByRole("button", { name: /本轮笔记/ }).click();
    assert.ok(await dock.locator(".stf-play-history button:visible").count() >= 2);
    await click("恢复星星");
    assert.ok(await dock.locator(".stf-play-history").isHidden());
    await page.waitForTimeout(350);
    assert.ok(await dock.locator(".stf-play-star").isHidden());
    await sweep();
    const discovery = dock.locator(".stf-play-star");
    const discoveredTitle = (await discovery.textContent()).replace("首星 · ", "");
    await discovery.click();
    await page.waitForSelector(".atlas-inspector");
    assert.equal(await page.locator(".atlas-inspector h3").textContent(), discoveredTitle);
    assert.equal(await page.evaluate(() => window.opened), undefined);
    assert.equal(await page.locator("[data-play-mode]").count(), 0);
    await page.locator(".atlas-inspector__primary").click();
    assert.ok((await page.evaluate(() => window.opened.id)).startsWith("note:"));
    await page.locator(".atlas-inspector__close").click();
    await click("黑洞吸星");
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("[data-play-mode]").count(), 0);
    await click("刺刺球");
    await click("探索知识");
    assert.equal(await page.locator("[data-play-mode]").count(), 0);
    await click("刺刺球");
    await page.evaluate(() => window.mounted.update(window.graph, window.prepared.seed, {}));
    assert.equal(await page.locator("[data-play-mode]").count(), 0);
    // Force both rejected and stalled audio starts. Only the test double is changed.
    await page.evaluate(() => {
      window.realAudio = window.AudioContext;
      window.AudioContext = class {
        state = "suspended";
        close() { return Promise.resolve(); }
        resume() { return Promise.reject(new Error("blocked")); }
      };
    });
    const prompt = page.getByRole("dialog", {name:"开启游戏音效"});
    await click("刺刺球");
    await prompt.waitFor({timeout:4000});
    await page.screenshot({path:path.join(output,viewport.width+"-sound-prompt.png")});
    await page.evaluate(() => { window.AudioContext = window.realAudio; });
    await prompt.getByRole("button", {name:"开启音效"}).click();
    await dock.getByRole("button", {name:"关闭音效"}).waitFor();
    await click("探索知识");
    await page.evaluate(() => {
      window.AudioContext = class {
        state = "suspended";
        close() { return Promise.resolve(); }
        resume() { return new Promise(() => {}); }
      };
    });
    await click("黑洞吸星");
    await prompt.waitFor({timeout:4000});
    await prompt.getByRole("button", {name:"静音游玩"}).click();
    await page.evaluate(() => { window.AudioContext = window.realAudio; });
    await click("刺刺球");
    assert.ok(await dock.getByRole("button", {name:"开启音效"}).isVisible());
    assert.ok(await prompt.isHidden());
    await click("探索知识");
    await page.evaluate(() => {
      window.mounted.dispose();
      window.runtime.dispose();
    });
    assert.equal(await page.locator("canvas").count(), 0);
    assert.deepEqual(errors, []);
    assert.deepEqual(await page.evaluate(() => window.cspViolations), []);
    assert.deepEqual(await page.evaluate(() => window.clipboardCalls), []);
    assert.deepEqual(external, []);
    report.views.push({
      viewport,
      layoutExact: true,
      staticShaderCsp: true, titleFocusAndGeometry: true, previewAndInspector: true,
      independentShareEdges: true, autoSound: true, soundRetryAndMute: true,
      sharePng: true, socialCard: true, avatarCrop: true, editableHighlights: true,
      blackHoleClip: true, urchinClip: true,
      hover: true,
      selection: true,
      reading: true,
      keyboard: true,
      dragAndSettle: true,
      assembly: true,
      playAndRestore: true, firstStarReading: true, mass, growth, capacity,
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
}
