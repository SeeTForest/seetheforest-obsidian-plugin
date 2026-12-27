import type { Create, NoteHighlight } from "./share";
import { avatarCrop, type SocialCard } from "./social-card";

export async function decodeAvatar(file: File, owner: Window) {
  if (file.size > 10 * 1024 * 1024) throw new Error("头像不能超过 10 MB，请选择较小的图片。");
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const header = String.fromCharCode(...bytes);
  if (!header.startsWith("\x89PNG\r\n\x1a\n") && !header.startsWith("\xff\xd8\xff") &&
    !(header.startsWith("RIFF") && header.slice(8) === "WEBP")) {
    throw new Error("请选择 PNG、JPG 或 WebP 图片。");
  }
  return owner.createImageBitmap(file).catch(() => {
    throw new Error("无法读取这张图片，请换一张重试。");
  });
}

export function socialEditor(
  panel: HTMLElement, create: Create, signal: AbortSignal, update: () => void, highlights: NoteHighlight[],
) {
  const owner = panel.ownerDocument.defaultView!;
  const group = (parent: HTMLElement, className: string) => {
    const el = create("div");
    el.className = className;
    parent.append(el);
    return el;
  };
  const button = (parent: HTMLElement, text: string, run: () => void) => {
    const b = create("button");
    b.type = "button";
    b.textContent = text;
    b.addEventListener("click", run);
    parent.append(b);
    return b;
  };
  const card: SocialCard = { portrait: false, name: "", topics: "", contact: "", zoom: 1, x: .5, y: .5, highlights };
  const formats = group(panel, "stf-share-options");
  formats.setAttribute("role", "group");
  formats.setAttribute("aria-label", "名片画幅");
  function orientation(tall: boolean) {
    card.portrait = tall;
    wide.setAttribute("aria-pressed", String(!tall));
    portrait.setAttribute("aria-pressed", String(tall));
  }
  const wide = button(formats, "横版 16∶9", () => { orientation(false); update(); });
  const portrait = button(formats, "竖版 3∶4", () => { orientation(true); update(); });
  orientation(false);
  const picker = group(panel, "stf-avatar-picker");
  const file = create("input");
  file.type = "file";
  file.hidden = true;
  file.accept = "image/png,image/jpeg,image/webp";
  file.setAttribute("aria-label", "选择头像文件");
  const crop = create("canvas");
  crop.width = crop.height = 180;
  crop.hidden = true;
  crop.tabIndex = 0;
  crop.setAttribute("aria-label", "头像取景，拖动或用方向键移动图片");
  crop.title = "拖动或用方向键移动图片";
  picker.append(file, crop);
  const actions = group(picker, "stf-avatar-actions");
  const buttons = group(actions, "stf-share-options");
  const select = button(buttons, "上传头像", () => file.click());
  const remove = button(buttons, "移除", () => {
    replace();
    select.focus();
  });
  const hint = create("small");
  const formatsHint = "本机选图 · PNG / JPG / WebP · ≤ 10 MB";
  hint.textContent = formatsHint;
  const zoom = create("input");
  zoom.type = "range";
  zoom.setAttribute("aria-label", "头像缩放");
  zoom.min = "1";
  zoom.max = "3";
  zoom.step = "0.05";
  zoom.value = "1";
  const error = create("small");
  error.setAttribute("role", "alert");
  actions.append(zoom, hint);
  panel.append(error);
  let busy = false;
  function position(x: number, y: number) {
    card.x = Math.max(0, Math.min(1, x));
    card.y = Math.max(0, Math.min(1, y));
    const avatar = card.avatar;
    if (avatar) {
      const region = avatarCrop(avatar.width, avatar.height, card);
      const ctx = crop.getContext("2d")!;
      ctx.clearRect(0, 0, crop.width, crop.height);
      ctx.drawImage(avatar, region.x, region.y, region.size, region.size, 0, 0, crop.width, crop.height);
    }
    update();
  }
  function replace(next?: ImageBitmap) {
    card.avatar?.close();
    card.avatar = next;
    select.textContent = next ? "更换头像" : "上传头像";
    remove.hidden = crop.hidden = zoom.hidden = !next;
    hint.textContent = next ? "拖动头像调整位置，滑动缩放" : formatsHint;
    error.textContent = "";
    card.zoom = 1;
    zoom.value = "1";
    if (!next) crop.getContext("2d")!.clearRect(0, 0, crop.width, crop.height);
    position(.5, .5);
  }
  remove.hidden = zoom.hidden = true;
  file.addEventListener("change", () => {
    const selected = file.files?.[0];
    file.value = "";
    if (!selected || busy) return;
    busy = select.disabled = remove.disabled = true;
    error.textContent = "";
    update();
    void decodeAvatar(selected, owner).then(bitmap => {
      if (signal.aborted) bitmap.close();
      else replace(bitmap);
    }, (e: unknown) => {
      if (!signal.aborted) error.textContent = e instanceof Error ? e.message : "无法读取头像。";
    }).finally(() => {
      busy = select.disabled = remove.disabled = false;
      if (!signal.aborted) update();
    });
  });
  zoom.addEventListener("input", () => {
    card.zoom = zoom.valueAsNumber;
    position(card.x, card.y);
  });
  let lastX = 0, lastY = 0;
  crop.addEventListener("pointerdown", e => {
    if (!e.isPrimary || e.button !== 0) return;
    crop.setPointerCapture(e.pointerId);
    lastX = e.clientX;
    lastY = e.clientY;
  });
  crop.addEventListener("pointermove", e => {
    const avatar = card.avatar;
    if (!avatar || !crop.hasPointerCapture(e.pointerId)) return;
    const { size } = avatarCrop(avatar.width, avatar.height, card);
    const ratio = size / crop.clientWidth;
    const dx = avatar.width > size ? (lastX - e.clientX) * ratio / (avatar.width - size) : 0;
    const dy = avatar.height > size ? (lastY - e.clientY) * ratio / (avatar.height - size) : 0;
    lastX = e.clientX;
    lastY = e.clientY;
    position(card.x + dx, card.y + dy);
  });
  crop.addEventListener("keydown", e => {
    const dx = e.key === "ArrowLeft" ? 1 : e.key === "ArrowRight" ? -1 : 0;
    const dy = e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0;
    if (!dx && !dy) return;
    e.preventDefault();
    position(card.x + dx * .05, card.y + dy * .05);
  });
  const fields = group(panel, "stf-social-fields");
  for (const [key, label, placeholder, max] of [
    ["name", "昵称", "你的名字或网名", 24],
    ["topics", "关注领域", "最多三项，用逗号分隔", 42],
    ["contact", "主页或联系", "可选，仅显示文字", 64],
  ] as const) {
    const wrap = create("label");
    const field = create("input");
    field.type = "text";
    field.maxLength = max;
    field.placeholder = placeholder;
    field.autocomplete = "off";
    field.addEventListener("input", () => { card[key] = field.value; update(); });
    wrap.append(label, field);
    fields.append(wrap);
  }
  const summary = create("summary");
  if (highlights.length) {
    const titles = create("label");
    const enabled = create("input");
    enabled.type = "checkbox";
    enabled.checked = true;
    titles.append(enabled, "显示大节点标题");
    const edit = create("details");
    summary.textContent = "检查与修改标题 · " + highlights.length;
    edit.append(summary);
    const tip = create("small");
    tip.textContent = "清空即可隐藏。改动只用于这张图，不会修改笔记。";
    edit.append(tip);
    for (const [i, point] of highlights.entries()) {
      const field = create("input");
      field.type = "text";
      field.autocomplete = "off";
      field.placeholder = "已隐藏";
      field.setAttribute("aria-label", "名片标题 " + (i + 1));
      field.value = point.title;
      field.addEventListener("input", () => { point.title = field.value; update(); });
      edit.append(field);
    }
    panel.append(titles, edit);
    enabled.addEventListener("input", () => {
      card.highlights = enabled.checked ? highlights : [];
      edit.hidden = !enabled.checked;
      update();
    });
  }
  signal.addEventListener("abort", () => {
    card.avatar?.close();
    card.avatar = undefined;
    crop.width = 0;
  }, { once: true });
  return {
    card, get busy() { return busy; },
    showCount(visible: number) {
      summary.textContent = "检查与修改标题 · 已显示 " + visible + " / " + highlights.length;
    },
  };
}
