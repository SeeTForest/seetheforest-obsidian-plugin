import type { PlaySound } from "./play-sound";
import type { Create } from "./share";
import { composite, starFrames } from "./share-frame";
import { resolveExportPalette } from "./themes";

export function recordClip(
  canvasHost: HTMLElement, create: Create, sound: PlaySound | undefined,
  progress: (seconds: number) => void, done: (clip?: Blob) => void,
) {
  const doc = canvasHost.ownerDocument;
  const owner = doc.defaultView!;
  const source = canvasHost.querySelector<HTMLCanvasElement>(
    '[data-physics-ready="true"] canvas.pixi-graph__surface',
  );
  const frame = create("canvas");
  const chunks: Blob[] = [];
  let recorder: MediaRecorder | undefined;
  let input: ReturnType<typeof starFrames> | undefined;
  let output: MediaStream | undefined;
  let timer = 0;
  let tick = 0;
  let finished = false;
  let complete = false;
  const hidden = () => { if (doc.hidden) finish(); };
  function finish(clip?: Blob, cancelled = false) {
    if (finished) return;
    finished = true;
    doc.removeEventListener("visibilitychange", hidden);
    owner.clearTimeout(timer);
    owner.clearInterval(tick);
    if (recorder && recorder.state !== "inactive") recorder.stop();
    sound?.stopRecording();
    input?.stop();
    output?.getTracks().forEach(t => t.stop());
    frame.width = 0;
    if (!cancelled) done(clip);
  }
  async function start() {
    if (!source || doc.hidden) throw new Error();
    const ground = resolveExportPalette(canvasHost).ground;
    const mimeType = ["video/mp4;codecs=avc1.42E01F,mp4a.40.2", "video/webm;codecs=vp8,opus", "video/webm"]
      .find(type => owner.MediaRecorder.isTypeSupported(type));
    if (!mimeType) throw new Error();
    doc.addEventListener("visibilitychange", hidden);
    timer = owner.setTimeout(() => finish(), 5000);
    // The only input is the signed renderer's transparent star layer. Composite
    // it on the Atlas ground color. No DOM, microphone or desktop capture.
    input = starFrames(source);
    const { value: first } = await input.read();
    if (!first) throw new Error();
    const ratio = Math.min(1, 1280 / first.displayWidth, 720 / first.displayHeight);
    frame.width = Math.floor(first.displayWidth * ratio / 2) * 2;
    frame.height = Math.floor(first.displayHeight * ratio / 2) * 2;
    const ctx = frame.getContext("2d")!;
    try { composite(ctx, first, ground); } finally { first.close(); }
    if (finished) return;
    output = frame.captureStream(30);
    if (sound) for (const track of sound.record().getAudioTracks()) output.addTrack(track);
    recorder = new owner.MediaRecorder(output, { mimeType, videoBitsPerSecond: 5_000_000 });
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    recorder.onerror = () => finish();
    recorder.onstop = () => finish(complete && chunks.length
      ? new Blob(chunks, { type: mimeType.split(";")[0] }) : undefined);
    recorder.start();
    const begin = owner.performance.now();
    let left = 8;
    progress(left);
    tick = owner.setInterval(() => {
      try {
        // Supply a final frame even if Atlas has come to rest.
        ctx.drawImage(frame, 0, 0, 1, 1, 0, 0, 1, 1);
        const remaining = Math.ceil(8 - (owner.performance.now() - begin) / 1000);
        if (remaining !== left && remaining > 0) progress(left = remaining);
      } catch { finish(); }
    }, 200);
    owner.clearTimeout(timer);
    timer = owner.setTimeout(() => {
      owner.clearInterval(tick);
      if (recorder?.state !== "recording" || owner.performance.now() - begin > 10000) return finish();
      complete = true;
      recorder.stop();
      timer = owner.setTimeout(() => finish(), 5000);
    }, 8000);
    while (!finished && !complete) {
      const { value } = await input.read();
      if (!value) return finish();
      try { if (!finished) composite(ctx, value, ground); } finally { value.close(); }
    }
  }
  void start().catch(() => finish());
  return () => finish(undefined, true);
}
