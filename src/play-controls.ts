import type {
  NetworkPlayMode,
  NetworkPlayEvent,
  NetworkPlayField,
  NetworkNode,
} from "@seetheforest/atlas";

import { PlaySound, voices } from "./play-sound";

type Create = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
) => HTMLElementTagNameMap[K];

/** One ephemeral game per panel. Never change the index or persist a score. */
export function createPlayControls(
  create: Create,
  host: HTMLElement,
  actions: {
    mode(value?: NetworkPlayMode): void;
    restore(): void;
    discover(id: string): void;
    node(id: string): NetworkNode | undefined;
    domains(): number;
  },
) {
  const bar = create("div");
  bar.className = "stf-play";
  bar.setAttribute("role", "group");
  bar.setAttribute("aria-label", "星图小游戏");
  const row = create("div");
  const info = create("div");
  info.className = "stf-round";
  const score = create("span");
  const chord = create("span");
  const button = (label: string, fn: () => void) => {
    const el = create("button");
    el.type = "button";
    el.textContent = label;
    el.addEventListener("click", fn);
    return el;
  };
  let mode: NetworkPlayMode | undefined;
  let first: NetworkNode | undefined;
  const groups = new Set<string>();
  let audio: PlaySound | undefined;
  let voice = 0;
  let finished = false;
  const metric = create("span");
  metric.className = "stf-play-metric";
  const energy = create("progress");
  energy.setAttribute("aria-label", "刺刺球能量");
  const feedback = create("span");
  feedback.className = "stf-play-feedback";
  const collected = new Map<string, NetworkNode>();
  const recent = create("div");
  recent.className = "stf-play-recent";
  const owner = host.ownerDocument.defaultView;
  let pending: NetworkNode | undefined;
  let timer: number | undefined;
  const titles: NetworkNode[] = [];
  function showLatest() {
    timer = undefined;
    if (!pending) return;
    titles.unshift(pending);
    pending = undefined;
    titles.length = Math.min(titles.length, 3);
    recent.textContent = "";
    for (const note of titles) {
      const title = create("div");
      title.textContent = note.label;
      recent.append(title);
    }
    recent.hidden = false;
    timer = owner?.setTimeout(showLatest, 1050);
  }
  let canChord = false;
  const black = button("黑洞吸星", () => switchTo("black-hole"));
  const bubbles = button("刺刺球", () => switchTo("urchin"));
  const restore = button("恢复星星", () => {
    reset();
    actions.restore();
  });
  const sound = button("开启音效", () => {
    if (audio) return mute();
    try {
      const Audio = owner?.AudioContext;
      if (!Audio) throw Error();
      const context = new Audio();
      const session = (audio = new PlaySound(context));
      sound.textContent = "关闭音效";
      sound.setAttribute("aria-pressed", "true");
      preset.hidden = false;
      void context.resume().catch(() => {
        if (audio === session) mute();
      });
      audio.preview(voice);
    } catch {
      mute();
      sound.title = "当前窗口无法播放音效";
    }
  });
  const preset = create("div");
  preset.className = "stf-voices";
  preset.setAttribute("role", "group");
  preset.setAttribute("aria-label", "音乐风格");
  const voiceLabel = create("span");
  voiceLabel.textContent = "音乐风格";
  const choices = voices.map((name, index) => {
    const choice = button(name, () => {
      voice = index;
      choices.forEach((item, i) => item.setAttribute("aria-pressed", String(i === voice)));
      audio?.preview(voice);
    });
    choice.setAttribute("aria-pressed", String(index === voice));
    return choice;
  });
  preset.append(voiceLabel, ...choices);
  sound.setAttribute("aria-pressed", "false");
  const exit = button("探索知识", () => leave());
  exit.title = "退出玩法，恢复星星并浏览笔记";
  black.title = "从小星星开始吸收，质量越大，能吸引的星星越大";
  bubbles.title = "划过星星，能量耗尽后停一下再继续";
  for (const [item, glyph] of [
    [black, "hole"], [bubbles, "urchin"], [exit, "explore"],
    [sound, "sound"], [restore, "restore"],
  ] as const) item.dataset.glyph = glyph;
  function discover(id: string) {
    leave();
    actions.discover(id);
  }
  const star = button("", () => {
    if (first) discover(first.id);
  });
  star.className = "stf-play-star";
  const history = create("div");
  history.className = "stf-play-history";
  let shown = 0;
  let notes: NetworkNode[] = [];
  const more = button("显示更多", appendNotes);
  function appendNotes() {
    for (const note of notes.slice(shown, shown + 25)) {
      const item = button(note.label, () => discover(note.id));
      item.title = note.label;
      history.append(item);
      shown++;
    }
    more.hidden = shown >= notes.length;
    history.append(more);
  }
  function showHistory(open: boolean) {
    history.hidden = !open;
    list.setAttribute("aria-expanded", String(open));
    history.textContent = "";
    shown = 0;
    notes = open ? [...collected.values()].reverse() : [];
    if (open) appendNotes();
  }
  const list = button("本轮笔记", () => showHistory(Boolean(history.hidden)));
  row.append(black, bubbles, exit, sound);
  info.append(score, metric, energy, feedback, chord, star, list, restore);
  bar.append(row, preset, info, history);
  host.append(bar, recent);
  function mute() {
    audio?.close();
    audio = undefined;
    preset.hidden = true;
    sound.setAttribute("aria-pressed", "false");
    sound.textContent = "开启音效";
  }
  function clearTitles() {
    if (timer !== undefined) owner?.clearTimeout(timer);
    timer = undefined;
    pending = undefined;
    titles.length = 0;
    recent.hidden = true;
    recent.textContent = "";
    collected.clear();
    list.hidden = true;
    showHistory(false);
  }
  function reset() {
    first = undefined;
    groups.clear();
    clearTitles();
    finished = false;
    metric.title = "";
    energy.value = 0;
    metric.textContent = mode === "black-hole" ? "质量 0" : "";
    feedback.textContent = "";
    energy.hidden = true;
    star.textContent = "";
    star.hidden = true;
    chord.textContent = "";
    chord.title = "";
    restore.disabled = true;
    score.textContent =
      mode === "black-hole" ? "移动鼠标吸引星星" : "划过星星，耗尽后充能";
  }
  function switchTo(next?: NetworkPlayMode) {
    if (mode && next === mode) return;
    if (mode) actions.restore();
    mode = next;
    canChord = mode === "urchin" && actions.domains() >= 3;
    reset();
    exit.setAttribute("aria-pressed", String(!mode));
    exit.disabled = !mode;
    restore.hidden = sound.hidden = info.hidden = !mode;
    black.setAttribute("aria-pressed", String(mode === "black-hole"));
    bubbles.setAttribute("aria-pressed", String(mode === "urchin"));
    if (mode) host.dataset.playing = mode;
    else {
      delete host.dataset.playing;
      mute();
    }
    actions.mode(mode);
  }
  function leave() {
    if (!mode) return;
    const focus = mode === "black-hole" ? black : bubbles;
    switchTo();
    focus.focus({ preventScroll: true });
  }
  function event(e: NetworkPlayEvent) {
    if (!mode) return;
    if (e.kind === "restore") {
      reset();
      return;
    }
    if ((mode === "urchin") !== (e.kind === "pop")) return;
    score.textContent =
      (e.remaining ? (mode === "urchin" ? "已戳破 " : "已吸入 ") : "已完成 ") +
      (e.total - e.remaining) +
      " / " +
      e.total;
    restore.disabled = false;
    finished = !e.remaining;
    if (mode === "black-hole") {
      metric.textContent =
        "质量 " + (e.mass ?? e.total - e.remaining).toLocaleString("en-US");
      if (e.growth !== undefined)
        metric.title = "黑洞成长 " + Math.round(e.growth * 100) + "%";
    }
    if (finished) feedback.textContent = "全部收集";
    let completed = false;
    for (const id of e.ids) {
      const node = actions.node(id);
      if (!node || !id.startsWith("note:")) continue;
      collected.set(id, node);
      if (mode === "black-hole") {
        pending = node;
        if (timer === undefined) showLatest();
      }
      if (!first) {
        first = node;
        star.textContent = "首星 · " + node.label;
        star.hidden = false;
      }
      if (
        canChord &&
        groups.size < 3 &&
        node.group &&
        node.group !== "未分类"
      ) {
        const before = groups.size;
        groups.add(node.group);
        if (groups.size !== before) {
          completed = groups.size === 3;
          chord.textContent = completed
            ? "三领域和弦"
            : "领域 " + groups.size + "/3";
          chord.title = [...groups].join(" · ");
        }
      }
    }
    list.hidden = collected.size < 2;
    list.textContent = "本轮笔记 " + collected.size;
    // Keep the open list stable while the last captures finish. Reopen to refresh.
    audio?.hit(e, completed, voice);
  }
  switchTo();
  return {
    bar,
    event,
    field(value: NetworkPlayField) {
      if (!mode || finished) return;
      if (mode === "black-hole") {
        audio?.field(value, voice);
        const hint = !value.active
          ? ""
          : (value.contactRadius ?? 0) > (value.maxCaptureRadius ?? Infinity)
            ? "先吸收小星"
            : (value.digestion ?? 0) > 0
              ? "消化中"
              : value.intensity > 0.08
                ? "牵引中"
                : "";
        if (feedback.textContent !== hint) feedback.textContent = hint;
      } else if (value.energy !== undefined && value.energyCapacity) {
        const ready = value.energyReady ?? value.energy >= 1;
        const charge = Math.floor(value.energy);
        const label =
          (ready ? "能量 " : "充能中 ") + charge + "/" + value.energyCapacity;
        if (metric.textContent === label) return;
        metric.textContent = label;
        energy.hidden = false;
        energy.max = value.energyCapacity;
        energy.value = charge;
        energy.title =
          "能量耗尽后收刺，恢复一半重新展开。戳得越多，能量上限越高。";
        energy.setAttribute("aria-valuetext", label);
        energy.setAttribute("data-ready", String(ready));
      }
    },
    active: () => Boolean(mode),
    stop() {
      if (mode) switchTo();
    },
    escape: leave,
    dispose() {
      clearTitles();
      mute();
    },
  };
}
