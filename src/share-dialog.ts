import { t } from "./i18n";
import { captureFrame } from "./share-frame";
import { cardDetail, paintShare, type Create, type ShareSource } from "./share";
import { socialEditor } from "./social-editor";
import { cardScale, paintSocialCard } from "./social-card";
import { resolveExportPalette } from "./themes";

export function openShare(root: HTMLElement, create: Create, source: ShareSource | Blob, onClose: () => void) {
  const owner = root.ownerDocument.defaultView!;
  const cancel = new AbortController();
  const dialog = create("dialog");
  dialog.className = "stf-share";
  const element = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "") => {
    const node = create(tag);
    node.textContent = text;
    return node;
  };
  const button = (label: string, run: () => void) => {
    const el = element("button", label);
    el.type = "button";
    el.addEventListener("click", run);
    return el;
  };
  const movie = "type" in source;
  const title = movie ? t("Preview clip") : t("Share graph");
  dialog.setAttribute("aria-label", title);
  const header = create("header");
  const closeButton = button(t("Close"), close);
  header.append(element("strong", title), closeButton);
  const stage = create("div");
  stage.className = "stf-share-stage";
  const status = element("p", t("Drawing the full graph…"));
  status.setAttribute("role", "status");
  const image = create("canvas");
  // This canvas is repeatedly exported to PNG. Keep redraws on the same CPU
  // backing store so switching previews cannot change antialiasing mid-edit.
  if (!movie) image.getContext("2d", { willReadFrequently: true });
  image.setAttribute("aria-label", t("Image preview"));
  const video = create("video");
  video.controls = true;
  video.playsInline = true;
  const controls = create("div");
  const footer = create("footer");
  const note = element("p", t("Created locally with graph structure and colors. Note titles, paths and panels are hidden. Check the preview before sharing."));
  const save = button(movie ? t("Save clip") : t("Save PNG"), () => {
    if (movie) download(source);
    else image.toBlob(blob => {
      if (blob) download(blob);
      else status.textContent = t("Could not create the image. Try again.");
    }, "image/png");
  });
  save.className = "stf-share-save";
  save.disabled = true;
  const copy = button(t("Copy image"), () => {
    try {
      if (!owner.navigator.clipboard?.write || !owner.ClipboardItem) return copyError();
      const png = new Promise<Blob>((resolve, reject) =>
        image.toBlob(blob => blob ? resolve(blob) : reject(new Error()), "image/png"));
      void owner.navigator.clipboard.write([new owner.ClipboardItem({ "image/png": png })])
        .then(() => { status.textContent = t("Image copied"); }, copyError);
    } catch { copyError(); }
  });
  function copyError() { status.textContent = t("Could not copy. Save the image instead."); }
  copy.disabled = true;
  const link = button(t("Copy demo link"), () => {
    try {
      void owner.navigator.clipboard.writeText("https://perrinyong.com/")
        .then(() => { status.textContent = t("Demo link copied"); }, () => {
          status.textContent = t("Demo at https://perrinyong.com/");
        });
    } catch { status.textContent = t("Demo at https://perrinyong.com/"); }
  });
  link.title = t("Link to the public demo at perrinyong.com. Your graph stays private.");
  footer.append(link);
  if (!movie) footer.append(copy);
  footer.append(save);
  dialog.append(header, stage, controls, note, status, footer);
  root.append(dialog);
  let videoUrl = "";
  function download(blob: Blob) {
    if (cancel.signal.aborted) return;
    const a = create("a");
    const url = owner.URL.createObjectURL(blob);
    a.href = url;
    a.download = "atlas-" + Date.now() + "." + (movie ? (blob.type === "video/mp4" ? "mp4" : "webm") : "png");
    dialog.append(a);
    a.click();
    a.remove();
    owner.setTimeout(() => owner.URL.revokeObjectURL(url), 1500);
    status.textContent = t("Save requested. Check your downloads.");
  }
  function close() {
    if (cancel.signal.aborted) return;
    cancel.abort();
    if (videoUrl) {
      video.pause();
      video.removeAttribute("src");
      video.load();
      owner.URL.revokeObjectURL(videoUrl);
    }
    image.width = 0;
    dialog.close();
    dialog.remove();
    onClose();
  }
  dialog.addEventListener("cancel", close);
  dialog.addEventListener("keydown", e => e.stopPropagation());
  dialog.showModal();
  if (movie) {
    videoUrl = owner.URL.createObjectURL(source);
    video.src = videoUrl;
    stage.append(video);
    save.disabled = false;
    status.textContent = t("Game clip · ") + source.type.split("/")[1]?.toUpperCase();
  } else {
    const today = new Date();
    const exportPalette = resolveExportPalette(root);
    const originalNote = note.textContent;
    const modes = create("div");
    modes.className = "stf-share-options";
    modes.setAttribute("role", "group");
    modes.setAttribute("aria-label", t("Share format"));
    const graphMode = button(t("Graph"), () => switchMode(false));
    const socialMode = button(t("Profile card"), () => switchMode(true));
    modes.append(graphMode, socialMode);
    header.insertBefore(modes, closeButton);
    const layout = create("div");
    layout.className = "stf-share-layout";
    header.after(layout);
    controls.className = "stf-share-config";
    layout.append(stage, controls);
    const panel = create("div");
    panel.className = "stf-social-editor";
    controls.append(panel);
    let editor: ReturnType<typeof socialEditor> | undefined;
    let social = false;
    let graphLines = source.edgesVisible;
    let socialLines = false;
    const input = (label: string, type = "checkbox") => {
      const wrap = create("label");
      const field = create("input");
      field.type = type;
      field.setAttribute("aria-label", label);
      if (type === "text") {
        field.maxLength = 24;
        field.placeholder = label;
        field.autocomplete = "off";
        wrap.append(field);
      } else wrap.append(field, label);
      controls.append(wrap);
      return field;
    };
    const lines = input(t("Show links"));
    lines.checked = source.edgesVisible;
    const card = input(t("Add title and byline"));
    const headline = input(t("My knowledge graph"), "text");
    const signature = input(t("Byline (optional)"), "text");
    const counts = input(t("Node and link counts"));
    const date = input(t("Today’s date"));
    function switchMode(next: boolean) {
      if (movie || social === next) return;
      if (social) socialLines = lines.checked;
      else graphLines = lines.checked;
      social = next;
      lines.checked = social ? socialLines : graphLines;
      if (social) editor ??= socialEditor(panel, create, cancel.signal, refresh, source.highlights());
      updateOptions();
      renderGraph();
    }
    function updateOptions() {
      dialog.classList.toggle("stf-share-social", social);
      panel.hidden = !social;
      card.parentElement!.hidden = social;
      graphMode.setAttribute("aria-pressed", String(!social));
      socialMode.setAttribute("aria-pressed", String(social));
      note.textContent = social
        ? t("Check your photo, note titles and details before sharing. The photo stays on this device until you close this preview.")
        : originalNote;
      image.setAttribute("aria-label", social ? t("Profile card preview") : t("Image preview"));
    }
    let surface: HTMLCanvasElement | undefined;
    const frames = new Map<boolean, HTMLCanvasElement>();
    const scales = new WeakMap<HTMLCanvasElement, number>();
    let pending: AbortController | undefined;
    cancel.signal.addEventListener("abort", () => {
      pending?.abort();
      for (const frame of frames.values()) frame.width = 0;
      frames.clear();
    }, { once: true });
    function refresh() {
      for (const el of [headline, signature]) el.parentElement!.hidden = social || !card.checked;
      for (const el of [counts, date]) el.parentElement!.hidden = !social && !card.checked;
      if (!surface || movie || cancel.signal.aborted) return;
      const values = { title: headline.value, signature: signature.value, counts: counts.checked, date: date.checked };
      const detail = cardDetail(source, values, today);
      if (social && editor) {
        if (editor.busy) {
          save.disabled = copy.disabled = true;
          status.textContent = t("Loading photo…");
          return;
        }
        const scale = scales.get(surface) ?? cardScale(surface, exportPalette.groundRgb);
        scales.set(surface, scale);
        editor.showCount(paintSocialCard(image, surface, editor.card, detail, scale, exportPalette));
      } else paintShare(image, surface, card.checked ? values : undefined, detail, exportPalette);
      image.hidden = false;
      status.textContent = "PNG · " + image.width + " × " + image.height;
      save.disabled = copy.disabled = false;
    }
    function renderGraph() {
      if (movie) return;
      pending?.abort();
      const visible = lines.checked;
      surface = frames.get(visible);
      if (surface) return refresh();
      image.hidden = true;
      save.disabled = copy.disabled = true;
      status.textContent = t("Drawing the full graph…");
      const task = pending = new AbortController();
      void captureFrame(dialog, create, node => source.mount(node, visible), task.signal, exportPalette)
        .then(result => {
          if (task.signal.aborted) return;
          frames.set(visible, result);
          surface = result;
          stage.append(image);
          refresh();
        }).catch(() => {
          if (!task.signal.aborted)
            status.textContent = t("Could not capture the graph. Keep the window visible, close the preview and try again.");
        });
    }
    updateOptions();
    refresh();
    lines.addEventListener("input", renderGraph);
    for (const field of [card, headline, signature, counts, date]) field.addEventListener("input", refresh);
    renderGraph();
  }
  return close;
}
