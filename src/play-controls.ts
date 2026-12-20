import type {
  NetworkPlayMode,
  NetworkPlayEvent,
  NetworkPlayField,
  NetworkNode,
} from "@seetheforest/atlas";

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
  let audio: AudioContext | undefined;
  let lastTone = -Infinity;
  let intensity = 0;
  let canChord = false;
  const black = button("黑洞吸星", () => switchTo("black-hole"));
  const bubbles = button("戳泡泡", () => switchTo("urchin"));
  const restore = button("恢复星星", () => {
    actions.restore();
    reset();
  });
  const sound = button("音效关", () => {
    if (audio) return mute();
    try {
      const Audio = host.ownerDocument.defaultView?.AudioContext;
      if (!Audio) throw Error();
      audio = new Audio();
      sound.textContent = "音效开";
      sound.setAttribute("aria-pressed", "true");
      void audio.resume().catch(mute);
      tone([523]);
    } catch {
      mute();
    }
  });
  sound.setAttribute("aria-pressed", "false");
  const exit = button("退出", () => leave());
  const star = button("", () => {
    const id = first?.id;
    if (id) {
      leave();
      actions.discover(id);
    }
  });
  star.className = "stf-play-star";
  row.append(black, bubbles, sound, restore, exit);
  info.append(score, chord, star);
  bar.append(row, info);
  host.append(bar);
  function mute() {
    if (audio) void audio.close().catch(() => {});
    audio = undefined;
    lastTone = -Infinity;
    sound.setAttribute("aria-pressed", "false");
    sound.textContent = "音效关";
  }
  function tone(notes: number[]) {
    if (!audio || (notes.length === 1 && audio.currentTime - lastTone < 0.07))
      return;
    lastTone = audio.currentTime;
    for (const frequency of notes) {
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0, lastTone);
      gain.gain.linearRampToValueAtTime(0.035, lastTone + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, lastTone + 0.2);
      oscillator.connect(gain).connect(audio.destination);
      oscillator.start();
      oscillator.stop(lastTone + 0.22);
    }
  }
  function reset() {
    first = undefined;
    groups.clear();
    intensity = 0;
    star.textContent = "";
    star.hidden = true;
    chord.textContent = "";
    chord.title = "";
    restore.disabled = true;
    score.textContent =
      mode === "black-hole" ? "移动鼠标吸引星星" : "划过星星，戳破泡泡";
  }
  function switchTo(next?: NetworkPlayMode) {
    if (mode && next === mode) return;
    if (mode) actions.restore();
    mode = next;
    canChord = mode === "urchin" && actions.domains() >= 3;
    reset();
    exit.hidden = restore.hidden = sound.hidden = info.hidden = !mode;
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
    if (e.kind === "restore") return reset();
    if ((mode === "urchin") !== (e.kind === "pop")) return;
    score.textContent =
      (e.remaining ? (mode === "urchin" ? "已戳破 " : "已吸入 ") : "已完成 ") +
      (e.total - e.remaining) +
      " / " +
      e.total;
    restore.disabled = false;
    let completed = false;
    for (const id of e.ids) {
      const node = actions.node(id);
      if (!node || !id.startsWith("note:")) continue;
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
    tone(
      completed || !e.remaining
        ? [392, 494, 587]
        : [mode === "urchin" ? 523 + e.size * 260 : 175 + intensity * 110],
    );
  }
  switchTo();
  return {
    bar,
    event,
    field(value: NetworkPlayField) {
      intensity = value.active ? value.intensity : 0;
    },
    active: () => Boolean(mode),
    stop() {
      if (mode) switchTo();
    },
    escape: leave,
    dispose: mute,
  };
}
