// npm run verify:network-browser -- --capture-stills. Uses the same signed renderer,
// real pointer input and a synthetic graph. No Vault, external assets or overlays.
import assert from "node:assert/strict";
import path from "node:path";
import { mkdtemp } from "node:fs/promises";

export async function capture(browser, url, output) {
  const frames = await mkdtemp(path.join(output, "game-"));

  const page = await browser.newPage({viewport:{width:900,height:600},
    deviceScaleFactor: 4 / 3});
  await page.route("**/*", route => route.request().url().startsWith(url)
    ? route.continue() : route.abort());
  await page.goto(url);
  await page.waitForSelector('[data-physics-ready="true"] canvas');
  await page.waitForTimeout(750);
  const dock = page.locator(".stf-play");
  const click = name => dock.getByRole("button", { name, exact:true }).click();
  let i = 0;
  const snap = async () => {
    await page.screenshot({path:path.join(frames, String(i++).padStart(3, "0") + ".png")});
  };
  await snap();
  const targets = await page.evaluate(() => window.prepared.seed.map(p => ({
    x: Math.round(450 + (p.x - 500)*6/7), y:Math.round(300 + (p.y - 350)*6/7), r:p.visualRadius,
  })).filter(p=>p.y>140 && p.y<510 && p.x>150 && p.x<750 && p.r<3));
  assert.ok(targets.length > 50);
  const nearest = (x,y) => targets.reduce((a,b) =>
    Math.hypot(a.x-x,a.y-y) < Math.hypot(b.x-x,b.y-y) ? a:b);
  for (const [mode, points] of [
    ["Black Hole", [[320,280],[385,380],[525,320],[580,230]]],
    ["Urchin", [[595,280],[370,335],[470,430],[540,215],[300,315]]],
  ]) {
    await click(mode);
    let a = nearest(...points[0]);
    for (const pair of points) {
      const b = nearest(...pair);
      for (let j=1; j<=10; j++) {
        await page.mouse.move(a.x + (b.x-a.x)*j/10,a.y+(b.y-a.y)*j/10, {steps:2});
        await page.waitForTimeout(42);
        await snap();
      }
      a=b;
    }
    console.log(mode, await dock.innerText(), i);
    assert.ok(await dock.locator(".stf-play-star").isVisible());
  }
  await click("Restore stars");
  await click("Explore");
  await page.close();
  console.log(frames);
}
