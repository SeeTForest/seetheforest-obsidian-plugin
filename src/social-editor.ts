import { t } from "./i18n";
import type { Create, NoteHighlight } from "./share";
import { avatarCrop, type SocialCard } from "./social-card";

declare const __CARD_LOGO__: string;

export async function decodeAvatar(file: File, owner: Window) {
  if (file.size > 10 * 1024 * 1024) throw new Error(t("Choose a photo no larger than 10 MB."));
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const header = String.fromCharCode(...bytes);
  if (!header.startsWith("\x89PNG\r\n\x1a\n") && !header.startsWith("\xff\xd8\xff") &&
    !(header.startsWith("RIFF") && header.slice(8) === "WEBP")) {
    throw new Error(t("Choose a PNG, JPG or WebP image."));
  }
  return owner.createImageBitmap(file).catch(() => {
    throw new Error(t("Could not read this image. Choose another."));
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
  const card: SocialCard = { portrait: false, name: "", topics: "", contact: "", zoom: 1, x: .5, y: .5, highlights, credit: true };
  const formats = group(panel, "stf-share-options");
  formats.setAttribute("role", "group");
  formats.setAttribute("aria-label", t("Card orientation"));
  function orientation(tall: boolean) {
    card.portrait = tall;
    wide.setAttribute("aria-pressed", String(!tall));
    portrait.setAttribute("aria-pressed", String(tall));
  }
  const wide = button(formats, t("Landscape 16∶9"), () => { orientation(false); update(); });
  const portrait = button(formats, t("Portrait 3∶4"), () => { orientation(true); update(); });
  orientation(false);
  const picker = group(panel, "stf-avatar-picker");
  const file = create("input");
  file.type = "file";
  file.hidden = true;
  file.accept = "image/png,image/jpeg,image/webp";
  file.setAttribute("aria-label", t("Choose a photo"));
  const crop = create("canvas");
  crop.width = crop.height = 180;
  crop.hidden = true;
  crop.tabIndex = 0;
  crop.setAttribute("aria-label", t("Crop photo. Drag or use the arrow keys to move it."));
  crop.title = t("Drag or use the arrow keys to move the photo");
  picker.append(file, crop);
  const actions = group(picker, "stf-avatar-actions");
  const buttons = group(actions, "stf-share-options");
  const select = button(buttons, t("Add photo"), () => file.click());
  const remove = button(buttons, t("Remove"), () => {
    replace();
    select.focus();
  });
  const hint = create("small");
  const formatsHint = t("Local file · PNG / JPG / WebP · ≤ 10 MB");
  hint.textContent = formatsHint;
  const zoom = create("input");
  zoom.type = "range";
  zoom.setAttribute("aria-label", t("Photo zoom"));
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
    select.textContent = next ? t("Change photo") : t("Add photo");
    remove.hidden = crop.hidden = zoom.hidden = !next;
    hint.textContent = next ? t("Drag to move. Use the slider to zoom.") : formatsHint;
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
      if (!signal.aborted) error.textContent = e instanceof Error ? e.message : t("Could not load the photo.");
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
    ["name", t("Display name"), t("Name or nickname"), 24],
    ["topics", t("Interests"), t("Art, code, music"), 42],
    ["contact", t("Contact"), t("Website or email"), 64],
  ] as const) {
    const wrap = create("label");
    const field = create("input");
    field.type = "text";
    field.maxLength = max;
    field.placeholder = placeholder;
    if (key === "topics") field.title = t("Up to 3, separated by commas");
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
    titles.append(enabled, t("Show key note titles"));
    const edit = create("details");
    summary.textContent = t("Review titles") + " · " + highlights.length;
    edit.append(summary);
    const tip = create("small");
    tip.textContent = t("Clear a title to hide it. Edits affect only this card.");
    edit.append(tip);
    for (const [i, point] of highlights.entries()) {
      const field = create("input");
      field.type = "text";
      field.autocomplete = "off";
      field.placeholder = t("Hidden");
      field.setAttribute("aria-label", t("Card title ") + (i + 1));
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
  const creditLabel = create("label");
  const credit = create("input");
  credit.type = "checkbox";
  credit.checked = card.credit;
  creditLabel.append(credit, t("Show Atlas credit"));
  panel.append(creditLabel);
  credit.addEventListener("input", () => {
    card.credit = credit.checked;
    update();
  });
  // Decode once per editor, entirely offline. A failed decode leaves the text credit usable.
  let loadingLogo = true;
  const bytes = Uint8Array.from(atob(__CARD_LOGO__), c => c.charCodeAt(0));
  void owner.createImageBitmap(new Blob([bytes], { type: "image/png" })).then(bitmap => {
    if (signal.aborted) bitmap.close();
    else card.logo = bitmap;
  }, () => {}).finally(() => {
    loadingLogo = false;
    if (!signal.aborted) update();
  });
  signal.addEventListener("abort", () => {
    card.logo?.close();
    card.logo = undefined;
    card.avatar?.close();
    card.avatar = undefined;
    crop.width = 0;
  }, { once: true });
  return {
    card, get busy() { return busy || (card.credit && loadingLogo); },
    showCount(visible: number) {
      summary.textContent = t("Review titles") + " · " + t("showing ") + visible + " / " + highlights.length;
    },
  };
}
