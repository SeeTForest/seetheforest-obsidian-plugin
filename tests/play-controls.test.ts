import { setLanguage } from "../src/i18n";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createPlayControls } from "../src/play-controls";

test("games isolate temporary progress, ignore non-notes and release optional sound", (testContext) => {
  // Exercise Chinese controls alongside the English browser suite.
  setLanguage("zh");
  testContext.after(() => setLanguage("en"));
  let opened = 0,
    closed = 0;
  const tones: number[] = [];
  class Audio {
    state = "running";
    currentTime = 1;
    destination = {};
    constructor() {
      opened++;
    }
    async resume() {}
    async close() {
      closed++;
    }
    createGain() {
      return {
        connect() {},
        gain: {
          setValueAtTime() {},
          linearRampToValueAtTime() {},
          exponentialRampToValueAtTime() {},
        },
      };
    }
    createOscillator() {
      return {
        frequency: { value: 0 },
        connect: () => ({ connect() {} }),
        start() {
          tones.push(this.frequency.value);
        },
        stop() {},
      };
    }
  }
  const elements: Mock[] = [];
  const pending = new Map<number, () => void>();
  class Mock {
    ownerDocument = {
      defaultView: {
        AudioContext: Audio,
        setTimeout(fn: () => void) {
          pending.set(1, fn);
          return 1;
        },
        clearTimeout(id: number) {
          pending.delete(id);
        },
      },
    };
    dataset = {};
    textContent = "";
    title = "";
    hidden = false;
    interactive = false;
    click = () => {};
    append() {}
    focus() {}
    setAttribute() {}
    addEventListener(_: string, fn: () => void) {
      this.interactive = true;
      this.click = fn;
    }
  }
  const find = (label: string) => {
    const el = elements.find((item) => item.textContent === label);
    assert.ok(el, label);
    return el;
  };
  const groups: Record<string, string> = {
    a: "A",
    b: "B",
    c: "C",
    d: "未分类",
  };
  const viewed: string[] = [];
  let restores = 0;
  let cancellations = 0;
  const game = createPlayControls(
    () => {
      const el = new Mock();
      elements.push(el);
      return el as never;
    },
    new Mock() as unknown as HTMLElement,
    {
      mode() {},
      record(_sound, progress) {
        progress(8);
        return () => { cancellations++; };
      },
      restore() {
        restores++;
      },
      domains: () => 3,
      node: (id) => ({ id, label: id, group: groups[id.slice(-1)] }) as never,
      discover: (id) => viewed.push(id),
    },
  );
  const field = { active: true, intensity: 0.5, speed: 1, pan: 0 };
  const pop = (...ids: string[]) =>
    game.event({ kind: "pop", ids, total: 10, remaining: 4, pan: 0, size: 1 });
  assert.equal(opened, 0);
  find("刺刺球").click();
  assert.equal(opened, 1);
  assert.deepEqual(tones, [523]);
  find("录制 8 秒").click();
  find("取消录制 · 8s").click();
  assert.equal(cancellations, 1);
  pop("tag:a", "note:a", "note:a", "note:d");
  assert.equal(find("领域 1/3").title, "A");
  pop("note:b", "note:c");
  assert.deepEqual(tones, [523, 392, 392, 494, 587]);
  assert.equal(find("三领域和弦").title, "A · B · C");
  assert.deepEqual(viewed, []);
  find("首星 · note:a").click();
  assert.deepEqual(viewed, ["note:a"]);
  assert.equal(restores, 1);
  assert.equal(closed, 1);
  assert.equal(game.active(), false);
  find("刺刺球").click();
  assert.equal(opened, 2);
  find("关闭音效").click();
  pop("note:b");
  assert.equal(find("领域 1/3").title, "B");
  game.field({ ...field, energy: 2.8, energyCapacity: 8, energyReady: false });
  find("充能中 2/8");
  game.field({ ...field, energy: 4.1, energyCapacity: 8, energyReady: true });
  find("能量 4/8");
  find("录制 8 秒").click();
  find("恢复星星").click();
  assert.equal(cancellations, 2);
  assert.equal(restores, 2);
  assert.ok(!elements.some((e) => e.textContent.startsWith("首星")));
  find("黑洞吸星").click();
  game.field({ ...field, contactRadius: 8, maxCaptureRadius: 6 });
  find("先吸收小星");
  game.field({ ...field, digestion: 0.1 });
  find("消化中");
  game.event({
    kind: "absorb",
    ids: ["note:c", "note:d"],
    total: 10,
    remaining: 8,
    mass: 27,
    growth: 0.25,
    pan: 0,
    size: 1,
  });
  assert.equal(find("质量 27").title, "黑洞成长 25%");
  assert.equal(pending.size, 1);
  find("本轮笔记 2").click();
  const collected = elements.find(
    (el) => el.interactive && el.textContent === "note:d",
  );
  assert.ok(collected);
  collected.click();
  assert.deepEqual(viewed, ["note:a", "note:d"]);
  assert.equal(pending.size, 0);
  assert.equal(game.active(), false);
  find("黑洞吸星").click();
  find("质量 0");
  find("录制 8 秒").click();
  game.escape();
  game.dispose();
  assert.equal(cancellations, 3);
  assert.equal(opened, 2, "explicit mute is respected on re-entry");
  assert.equal(closed, 2);
});
