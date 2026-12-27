import type { NetworkPlayEvent, NetworkPlayField } from "@seetheforest/atlas";

export const voices = ["星海潮汐", "绒音钢琴", "暖木水滴"] as const;

// All voices are synthesized in the panel's own window, with no audio downloads.
export class PlaySound {
  private lastHit = -Infinity;
  private lastField = -Infinity;
  private lastRadius = 0;
  private recording?: MediaStreamAudioDestinationNode;
  private silence?: ConstantSourceNode;
  record() {
    this.recording = this.audio.createMediaStreamDestination();
    // Keep the recording clock running through gaps between hits. This
    // zero signal never goes to the speakers.
    this.silence = this.audio.createConstantSource();
    this.silence.offset.value = 0;
    this.silence.connect(this.recording);
    this.silence.start();
    return this.recording.stream;
  }
  stopRecording() {
    this.silence?.stop();
    this.silence?.disconnect();
    this.silence = undefined;
    this.recording?.stream.getTracks().forEach(track => track.stop());
    this.recording = undefined;
  }
  constructor(private readonly audio: AudioContext) {}

  close() {
    this.stopRecording();
    void this.audio.close().catch(() => {});
  }

  private note(
    hz: number,
    volume: number,
    duration: number,
    pan: number,
    voice: number,
  ) {
    const ctx = this.audio;
    const t = ctx.currentTime;
    const wave = ctx.createOscillator();
    wave.type = voice === 1 ? "triangle" : "sine";
    wave.frequency.value = hz;
    if (voice === 2) {
      wave.frequency.setValueAtTime(hz * 1.5, t);
      wave.frequency.exponentialRampToValueAtTime(hz, t + 0.065);
    }
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    wave.connect(gain);
    if (ctx.createStereoPanner) {
      const stereo = ctx.createStereoPanner();
      stereo.pan.value = Math.max(-1, Math.min(1, pan));
      gain.connect(stereo).connect(ctx.destination);
      if (this.recording) stereo.connect(this.recording);
    } else {
      gain.connect(ctx.destination);
      if (this.recording) gain.connect(this.recording);
    }
    wave.start();
    wave.stop(t + duration + 0.02);
  }

  preview(voice: number) {
    this.note(523, 0.035, 0.32, 0, voice);
  }

  hit(event: NetworkPlayEvent, chord: boolean, voice: number) {
    const now = this.audio.currentTime;
    if (chord || !event.remaining) {
      for (const hz of [392, 494, 587])
        this.note(hz, 0.026, 0.65, event.pan, voice);
    } else if (now - this.lastHit >= 0.055) {
      const hz =
        event.kind === "pop"
          ? 784 - event.size * 392
          : 220 - event.size * 60 - (event.growth ?? 0) * 55;
      this.note(hz, 0.038, voice === 0 ? 0.42 : 0.23, event.pan, voice);
    } else return;
    this.lastHit = now;
  }

  field(field: NetworkPlayField, voice: number) {
    const now = this.audio.currentTime;
    const radius = field.contactRadius ?? 0;
    const digesting = (field.digestion ?? 0) > 0;
    const tooLarge = radius > (field.maxCaptureRadius ?? Infinity);
    const newContact = radius > 0 && this.lastRadius === 0;
    this.lastRadius = radius;
    if (!field.active || (!digesting && !newContact && field.intensity < 0.08))
      return;
    if (now - this.lastField < (digesting ? 0.19 : 0.32)) return;
    this.lastField = now;
    this.note(
      tooLarge ? 82 : digesting ? 116 : 98 + 48 * field.intensity,
      digesting ? 0.023 : 0.012,
      0.34,
      field.pan,
      voice,
    );
  }
}
