import { t } from "./i18n";
import type { Create } from "./share";
import { resolveExportPalette, type ExportPalette } from "./themes";

// Desktop Chromium exposes this API on window. Retain alpha while reading
// WebGL frames after swap. A video element can flatten them onto black.
type Processor = new (options: { track: MediaStreamTrack }) => {
  readable: ReadableStream<VideoFrame>;
};
export function starFrames(canvas: HTMLCanvasElement) {
  const owner = canvas.ownerDocument.defaultView as (Window & {
    MediaStreamTrackProcessor?: Processor;
  }) | null;
  const Reader = owner?.MediaStreamTrackProcessor;
  if (!Reader) throw new Error(t("This window cannot capture the graph"));
  const stream = canvas.captureStream(30);
  const track = stream.getVideoTracks()[0]!;
  try {
    const reader = new Reader({ track }).readable.getReader();
    return {
      read: () => reader.read(),
      stop() {
        void reader.cancel().catch(() => {});
        track.stop();
      },
    };
  } catch (error) {
    track.stop();
    throw error;
  }
}

export function composite(
  ctx: CanvasRenderingContext2D,
  frame: VideoFrame,
  ground = "#090d12",
) {
  const { width, height } = ctx.canvas;
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(frame, 0, 0, width, height);
}

export async function captureFrame(
  host: HTMLElement, create: Create, mount: (stage: HTMLElement) => () => void,
  signal: AbortSignal, palette: ExportPalette = resolveExportPalette(host),
): Promise<HTMLCanvasElement> {
  const owner = host.ownerDocument.defaultView!;
  const [bgR, bgG, bgB] = palette.groundRgb;
  const stage = create("div");
  stage.className = "stf-share-render";
  stage.inert = true;
  stage.setAttribute("aria-hidden", "true");
  host.append(stage);
  const image = create("canvas");
  image.width = 1500;
  image.height = 1050;
  const ctx = image.getContext("2d", { willReadFrequently: true })!;
  let frames: ReturnType<typeof starFrames> | undefined;
  let dispose: (() => void) | undefined;
  let timer = 0;
  let abort: () => void = () => {};
  const observer = new owner.MutationObserver(connect);
  let failure: () => void;
  let success: () => void;
  async function read(input: ReturnType<typeof starFrames>) {
    while (!signal.aborted) {
      const { value } = await input.read();
      if (!value) return failure();
      try {
        if (!stage.querySelector('[data-physics-ready="true"] canvas.pixi-graph__surface')) continue;
        composite(ctx, value, palette.ground);
        const pixels = ctx.getImageData(0, 0, image.width, image.height).data;
        for (let i = 0; i < pixels.length; i += 4)
          if (
            Math.max(
              Math.abs(pixels[i]! - bgR),
              Math.abs(pixels[i + 1]! - bgG),
              Math.abs(pixels[i + 2]! - bgB),
            ) > 18
          ) return success();
      } finally { value.close(); }
    }
  }
  function connect() {
    const canvas = stage.querySelector<HTMLCanvasElement>("canvas.pixi-graph__surface");
    if (!canvas || frames) return;
    try {
      frames = starFrames(canvas);
      observer.disconnect();
      void read(frames).catch(failure);
    } catch { failure(); }
  }
  try {
    return await new Promise<HTMLCanvasElement>((resolve, reject) => {
      success = () => resolve(image);
      failure = () => reject(new Error(t("Could not read the graph image")));
      abort = () => reject(new DOMException("Cancelled", "AbortError"));
      if (signal.aborted) return abort();
      signal.addEventListener("abort", abort, { once: true });
      timer = owner.setTimeout(failure, 12000);
      observer.observe(stage, { childList: true, subtree: true });
      dispose = mount(stage);
      connect();
    });
  } finally {
    observer.disconnect();
    owner.clearTimeout(timer);
    signal.removeEventListener("abort", abort);
    frames?.stop();
    dispose?.();
    stage.remove();
  }
}
