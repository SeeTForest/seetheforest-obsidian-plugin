import { captureFrame } from "./share-frame";
import { cardDetail, paintShare, type Create, type ShareSource } from "./share";
import { socialEditor } from "./social-editor";
import { cardScale, paintSocialCard } from "./social-card";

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
  const title = movie ? "预览游戏短片" : "分享星图";
  dialog.setAttribute("aria-label", title);
  const header = create("header");
  const closeButton = button("关闭", close);
  header.append(element("strong", title), closeButton);
  const stage = create("div");
  stage.className = "stf-share-stage";
  const status = element("p", "正在绘制完整星图…");
  status.setAttribute("role", "status");
  const image = create("canvas");
  // This canvas is repeatedly exported to PNG. Keep redraws on the same CPU
  // backing store so switching previews cannot change antialiasing mid-edit.
  if (!movie) image.getContext("2d", { willReadFrequently: true });
  image.setAttribute("aria-label", "导出图片预览");
  const video = create("video");
  video.controls = true;
  video.playsInline = true;
  const controls = create("div");
  const footer = create("footer");
  const note = element("p", "仅在本机生成，保留网络结构和配色。笔记标题、路径和阅读卡均不入画。分享前请检查预览。");
  const save = button(movie ? "保存短片" : "保存 PNG", () => {
    if (movie) download(source);
    else image.toBlob(blob => {
      if (blob) download(blob);
      else status.textContent = "生成图片失败，请重试。";
    }, "image/png");
  });
  save.className = "stf-share-save";
  save.disabled = true;
  const copy = button("复制图片", () => {
    try {
      if (!owner.navigator.clipboard?.write || !owner.ClipboardItem) return copyError();
      const png = new Promise<Blob>((resolve, reject) =>
        image.toBlob(blob => blob ? resolve(blob) : reject(new Error()), "image/png"));
      void owner.navigator.clipboard.write([new owner.ClipboardItem({ "image/png": png })])
        .then(() => { status.textContent = "图片已复制"; }, copyError);
    } catch { copyError(); }
  });
  function copyError() { status.textContent = "无法复制，请使用保存按钮。"; }
  copy.disabled = true;
  const link = button("复制体验链接", () => {
    try {
      void owner.navigator.clipboard.writeText("https://perrinyong.com/")
        .then(() => { status.textContent = "已复制公开星图链接"; }, () => {
          status.textContent = "体验地址 https://perrinyong.com/";
        });
    } catch { status.textContent = "体验地址 https://perrinyong.com/"; }
  });
  link.title = "公开博客 perrinyong.com，不包含你的星图";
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
    status.textContent = "已请求保存，请检查下载位置。";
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
    status.textContent = "游戏实录 · " + source.type.split("/")[1]?.toUpperCase();
  } else {
    const today = new Date();
    const originalNote = note.textContent;
    const modes = create("div");
    modes.className = "stf-share-options";
    modes.setAttribute("role", "group");
    modes.setAttribute("aria-label", "分享样式");
    const graphMode = button("星图", () => switchMode(false));
    const socialMode = button("社交名片", () => switchMode(true));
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
    const lines = input("显示连线");
    lines.checked = source.edgesVisible;
    const card = input("添加标题与署名");
    const headline = input("我的知识星图", "text");
    const signature = input("署名（可选）", "text");
    const counts = input("节点与关系数");
    const date = input("今天的日期");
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
        ? "名片会包含预览中的头像、笔记标题和填写的信息。请检查后再分享。头像仅本次使用，不上传。"
        : originalNote;
      image.setAttribute("aria-label", social ? "社交名片预览" : "导出图片预览");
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
          status.textContent = "正在读取头像…";
          return;
        }
        const scale = scales.get(surface) ?? cardScale(surface);
        scales.set(surface, scale);
        editor.showCount(paintSocialCard(image, surface, editor.card, detail, scale));
      } else paintShare(image, surface, card.checked ? values : undefined, detail);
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
      status.textContent = "正在绘制完整星图…";
      const task = pending = new AbortController();
      void captureFrame(dialog, create, node => source.mount(node, visible), task.signal)
        .then(result => {
          if (task.signal.aborted) return;
          frames.set(visible, result);
          surface = result;
          stage.append(image);
          refresh();
        }).catch(() => {
          if (!task.signal.aborted)
            status.textContent = "未取得有效星图。请保持窗口可见，关闭预览后重试。";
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
