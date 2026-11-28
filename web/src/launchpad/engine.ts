import type {
  LaunchpadEngineApi,
  LPBeat,
  LPMasterFx,
  LPPad,
  LPSampleDef,
} from "./types";

interface LoopVoice {
  pad: LPPad;
  sample: LPSampleDef;
  timer: number;
  startedAt: number;
  beatMs: number;
}

const DEFAULT_FX: LPMasterFx = { filter: 1, reverb: 0, delay: 0, drive: 0, stutter: false };

function factor(semitones: number): number {
  return 2 ** (semitones / 12);
}

class LaunchpadEngine implements LaunchpadEngineApi {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private shaper: WaveShaperNode | null = null;
  private noise: AudioBuffer | null = null;
  private bpm = 128;
  private fx: LPMasterFx = { ...DEFAULT_FX };
  private loops = new Map<string, LoopVoice>();
  private oneShots = new Map<string, number>();
  private sources = new Set<AudioScheduledSourceNode>();
  private padListeners = new Set<(padId: string, playing: boolean) => void>();
  private beatListeners = new Set<(beat: LPBeat) => void>();
  private beatStart = 0;

  async init(): Promise<void> {
    if (this.context) return;
    this.context = new AudioContext();
    const master = this.context.createGain();
    master.gain.value = 0.85;
    const filter = this.context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 18000;
    const shaper = this.context.createWaveShaper();
    shaper.curve = this.driveCurve(0);
    master.connect(filter);
    filter.connect(shaper);
    shaper.connect(this.context.destination);
    this.master = master;
    this.filter = filter;
    this.shaper = shaper;
    this.beatStart = performance.now();
    window.setInterval(() => this.emitBeat(), 50);
  }

  isReady(): boolean {
    return this.context !== null;
  }

  setBpm(bpm: number): void {
    this.bpm = Math.max(40, Math.min(240, bpm));
    this.beatStart = performance.now();
    const loops = [...this.loops.values()];
    for (const loop of loops) this.stopPad(loop.pad.id);
    for (const loop of loops) this.launchPad(loop.pad, loop.sample);
  }

  getBpm(): number {
    return this.bpm;
  }

  triggerPad(pad: LPPad, sample: LPSampleDef): void {
    this.voice(pad, sample);
    this.emitPad(pad.id, true);
    const prior = this.oneShots.get(pad.id);
    if (prior) window.clearTimeout(prior);
    const timer = window.setTimeout(() => {
      this.oneShots.delete(pad.id);
      this.emitPad(pad.id, false);
    }, Math.max(120, sample.duration * 1000));
    this.oneShots.set(pad.id, timer);
  }

  releasePad(padId: string): void {
    this.stopPad(padId);
  }

  launchPad(pad: LPPad, sample: LPSampleDef): void {
    this.stopPad(pad.id);
    const beatMs = Math.max(80, 60000 / this.bpm);
    const hit = () => this.voice(pad, sample);
    hit();
    const timer = window.setInterval(hit, beatMs);
    this.loops.set(pad.id, { pad, sample, timer, startedAt: performance.now(), beatMs });
    this.emitPad(pad.id, true);
  }

  stopPad(padId: string): void {
    const loop = this.loops.get(padId);
    if (loop) {
      window.clearInterval(loop.timer);
      this.loops.delete(padId);
    }
    const shot = this.oneShots.get(padId);
    if (shot) {
      window.clearTimeout(shot);
      this.oneShots.delete(padId);
    }
    this.emitPad(padId, false);
  }

  stopAll(): void {
    for (const id of [...this.loops.keys()]) this.stopPad(id);
    for (const id of [...this.oneShots.keys()]) this.stopPad(id);
    for (const source of this.sources) {
      try {
        source.stop();
      } catch {
        // Already ended.
      }
    }
    this.sources.clear();
  }

  isPadPlaying(padId: string): boolean {
    return this.loops.has(padId) || this.oneShots.has(padId);
  }

  padProgress(padId: string): number {
    const loop = this.loops.get(padId);
    if (loop) return ((performance.now() - loop.startedAt) % loop.beatMs) / loop.beatMs;
    return 0;
  }

  setMasterFx(patch: Partial<LPMasterFx>): void {
    this.fx = { ...this.fx, ...patch };
    if (this.filter) this.filter.frequency.value = 120 + this.fx.filter * 16800;
    if (this.shaper) this.shaper.curve = this.driveCurve(this.fx.drive);
  }

  getMasterFx(): LPMasterFx {
    return { ...this.fx };
  }

  onBeat(cb: (beat: LPBeat) => void): () => void {
    this.beatListeners.add(cb);
    return () => this.beatListeners.delete(cb);
  }

  onPadState(cb: (padId: string, playing: boolean) => void): () => void {
    this.padListeners.add(cb);
    return () => this.padListeners.delete(cb);
  }

  async resume(): Promise<void> {
    if (this.context?.state === "suspended") await this.context.resume();
  }

  preview(sample: LPSampleDef, gain = 0.8): void {
    this.voice(
      {
        id: `preview-${sample.id}`,
        index: -1,
        label: sample.name,
        sampleId: sample.id,
        mode: "oneshot",
        quantize: "off",
        gain,
        pitch: 0,
        reverse: false,
        cutoff: 1,
        reverb: 0,
        delay: 0,
        color: sample.color,
      },
      sample,
    );
  }

  private emitPad(padId: string, playing: boolean): void {
    for (const listener of this.padListeners) listener(padId, playing);
  }

  private emitBeat(): void {
    const beatMs = Math.max(80, 60000 / this.bpm);
    const elapsed = performance.now() - this.beatStart;
    const beats = elapsed / beatMs;
    const beat: LPBeat = {
      bar: Math.floor(beats / 4),
      beat: Math.floor(beats) % 4,
      pos: beats % 1,
    };
    for (const listener of this.beatListeners) listener(beat);
  }

  private driveCurve(amount: number): Float32Array<ArrayBuffer> {
    const samples = 256;
    const curve = new Float32Array(new ArrayBuffer(samples * 4));
    const k = amount * 40;
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = k === 0 ? x : ((1 + k) * x) / (1 + k * Math.abs(x));
    }
    return curve;
  }

  private voice(pad: LPPad, sample: LPSampleDef): void {
    const context = this.context;
    const master = this.master;
    if (!context || !master) return;
    const now = context.currentTime;
    const gain = context.createGain();
    gain.gain.value = Math.max(0, pad.gain);
    gain.connect(master);
    const synth = sample.synthId ?? sample.category;
    const pitch = factor(pad.pitch);

    if (/kick|bass|impact/.test(synth)) {
      const osc = context.createOscillator();
      const high = synth.includes("kick") ? 150 : 110;
      const low = synth.includes("kick") ? 45 : 55;
      osc.type = synth.includes("bass") ? "sawtooth" : "sine";
      osc.frequency.setValueAtTime(high * pitch, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, low * pitch), now + 0.18);
      gain.gain.setValueAtTime(0.9, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + sample.duration);
      this.play(osc, gain, now, sample.duration);
      return;
    }

    if (/snare|clap|hat|ride|crash|shaker|tambourine|loop/.test(synth)) {
      const source = context.createBufferSource();
      source.buffer = this.noiseBuffer(context);
      const filter = context.createBiquadFilter();
      filter.type = /hat|ride|crash|shaker|tambourine/.test(synth) ? "highpass" : "bandpass";
      filter.frequency.value = /hat|ride|crash/.test(synth) ? 7000 : 1800;
      filter.Q.value = 1.2;
      source.connect(filter);
      filter.connect(gain);
      gain.gain.setValueAtTime(0.55, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + sample.duration);
      this.play(source, gain, now, sample.duration);
      return;
    }

    const osc = context.createOscillator();
    osc.type = /vox|pad|warm/.test(synth) ? "square" : "triangle";
    osc.frequency.value = (synth.includes("bell") ? 660 : synth.includes("bass") ? 82 : 330) * pitch;
    gain.gain.setValueAtTime(0.35, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + sample.duration);
    this.play(osc, gain, now, sample.duration);
  }

  private play(
    source: AudioScheduledSourceNode,
    gain: GainNode,
    now: number,
    duration: number,
  ): void {
    source.connect(gain);
    source.onended = () => {
      this.sources.delete(source);
      source.disconnect();
      gain.disconnect();
    };
    this.sources.add(source);
    source.start(now);
    source.stop(now + duration);
  }

  private noiseBuffer(context: AudioContext): AudioBuffer {
    if (this.noise) return this.noise;
    const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buffer;
    return buffer;
  }
}

let engine: LaunchpadEngine | null = null;

export function getLaunchpadEngine(): LaunchpadEngineApi {
  engine ??= new LaunchpadEngine();
  return engine;
}
