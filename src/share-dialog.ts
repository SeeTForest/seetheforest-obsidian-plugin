import { captureFrame } from "./share-frame";
import { cardDetail, paintShare, type Create, type ShareSource } from "./share";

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
    let surface: HTMLCanvasElement | undefined;
    const frames = new Map<boolean, HTMLCanvasElement>();
    let pending: AbortController | undefined;
    cancel.signal.addEventListener("abort", () => pending?.abort(), { once: true });
    function refresh() {
      for (const el of [headline, signature, counts, date]) el.parentElement!.hidden = !card.checked;
      if (!surface || movie) return;
      const values = { title: headline.value, signature: signature.value, counts: counts.checked, date: date.checked };
      paintShare(image, surface, card.checked ? values : undefined, cardDetail(source, values, today));
      status.textContent = "PNG · " + image.width + " × " + image.height;
      save.disabled = copy.disabled = false;
    }
    function renderGraph() {
      if (movie) return;
      pending?.abort();
      const visible = lines.checked;
      surface = frames.get(visible);
      if (surface) return refresh();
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
    refresh();
    lines.addEventListener("input", renderGraph);
    controls.addEventListener("input", refresh);
    renderGraph();
  }
  return close;
}
