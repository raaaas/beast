import {
  evaluate,
  getAudioContext,
  getSuperdoughAudioController,
  hush as strudelHush,
  initAudio,
  initStrudel,
  samples,
  superdough,
  type WebRepl,
} from "@strudel/web";
import type { MonoModel, Quantize } from "../state/types";
import { degreeToMidi, midiToFreq } from "./visual/scale";
import { nextQuantizeCycle, onsetLatencyMs } from "./quantize";
import { validateCode, type Ev, type ValidateResult } from "./validator";

export interface Engine {
  init(): Promise<void>;
  setBpm(bpm: number): void;
  apply(program: string, at: Quantize): Promise<void>;
  hush(): void;
  validate(code: string): Promise<ValidateResult>;
  onCycle(cb: (cycle: number, pos: number) => void): () => void;
  loadSamples(map: Record<string, string[]> | string): Promise<void>;
}

/** One tap-to-onset measurement, logged to the console and the status chip. */
export interface LatencySample {
  mode: Quantize;
  tapCycle: number;
  targetCycle: number;
  /** quantize wait predicted from cycles (ms) */
  scheduledMs: number;
  /** wall time until the ticker observed the target cycle (ms) */
  detectedMs: number;
  /** predicted tap -> audible onset, incl. output device latency (ms) */
  audibleMs: number;
  outputLatencyMs: number;
  at: number;
}

/** Extra members the Play screen needs; the spec Engine contract stays intact. */
export interface PlayEngine extends Engine {
  isReady(): boolean;
  nowCycle(): number;
  /** Arm a tap-to-onset measurement for the next apply() (called on pad tap). */
  markTap(): void;
  lastLatency(): LatencySample | null;
  onLatency(cb: (sample: LatencySample) => void): () => void;
  /** Fade the master output to silence over `seconds` (PANIC). */
  fadeOut(seconds: number): Promise<void>;
  /** Restore the master output after a panic fade. */
  restoreMaster(): void;
  /** One-off keyboard preview; never touches the scheduler/pattern. */
  audition(model: MonoModel, degree: number, midi?: number): Promise<void>;
  dispose(): void;
}

const MIN_BPM = 40;
const MAX_BPM = 220;

function clampBpm(bpm: number): number {
  return Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(bpm)));
}

function nowMs(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

/**
 * Strudel-backed Engine. `init()` must run inside a user gesture: Strudel
 * creates the AudioContext synchronously inside initStrudel(), then initAudio()
 * resumes it and loads the (bundled) AudioWorklets.
 */
export class StrudelEngine implements PlayEngine {
  private repl: WebRepl | null = null;
  private initializing: Promise<void> | null = null;
  private bpm = 132;

  private cycleListeners = new Set<(cycle: number, pos: number) => void>();
  private latencyListeners = new Set<(sample: LatencySample) => void>();
  private lastLatencySample: LatencySample | null = null;

  private raf: number | null = null;
  private lastEmit = 0;
  private lastRaw = 0;
  private cycleOffset = 0;
  private tapMark: { perf: number; cycle: number } | null = null;
  private pendingLatency: {
    tapPerf: number;
    tapCycle: number;
    targetCycle: number;
    scheduledMs: number;
    outputLatencyMs: number;
    mode: Quantize;
  } | null = null;

  init(): Promise<void> {
    if (this.initializing) return this.initializing;
    this.initializing = (async () => {
      // initStrudel() creates the AudioContext synchronously; call initAudio()
      // before the first await so resume() runs inside the user gesture (iOS).
      const strudelReady = initStrudel();
      const audioReady = initAudio();
      const repl = await strudelReady;
      this.repl = repl;
      repl.setCps(this.bpm / 240);
      await audioReady;
      this.startClock();
    })();
    return this.initializing;
  }

  isReady(): boolean {
    return this.repl !== null;
  }

  setBpm(bpm: number): void {
    this.bpm = clampBpm(bpm);
    this.repl?.setCps(this.bpm / 240);
  }

  async apply(program: string, at: Quantize): Promise<void> {
    const mark = this.tapMark;
    this.tapMark = null;
    const tapPerf = mark?.perf ?? nowMs();
    const tapCycle = mark?.cycle ?? this.nowCycle();
    await this.init();
    await evaluate(program, true);
    if (!mark) return;

    // Strudel's cyclist swaps patterns at the next whole-cycle query. Round up
    // from the post-eval clock so a slow eval that crossed a boundary is logged
    // truthfully as a later cycle.
    const afterEval = this.nowCycle();
    const targetCycle = Math.max(nextQuantizeCycle(tapCycle, at), Math.ceil(afterEval + 1e-6));
    const outputLatencyMs = this.outputLatencyMs();
    this.pendingLatency = {
      tapPerf,
      tapCycle,
      targetCycle,
      scheduledMs: onsetLatencyMs(tapCycle, targetCycle, this.bpm / 240, 0),
      outputLatencyMs,
      mode: at,
    };
  }

  markTap(): void {
    this.tapMark = { perf: nowMs(), cycle: this.nowCycle() };
  }

  hush(): void {
    this.pendingLatency = null;
    if (this.repl) strudelHush();
  }

  validate(code: string): Promise<ValidateResult> {
    return validateCode(code);
  }

  onCycle(cb: (cycle: number, pos: number) => void): () => void {
    this.cycleListeners.add(cb);
    return () => this.cycleListeners.delete(cb);
  }

  onLatency(cb: (sample: LatencySample) => void): () => void {
    this.latencyListeners.add(cb);
    return () => this.latencyListeners.delete(cb);
  }

  lastLatency(): LatencySample | null {
    return this.lastLatencySample;
  }

  async loadSamples(map: Record<string, string[]> | string): Promise<void> {
    await this.init();
    await samples(map);
  }

  nowCycle(): number {
    return this.readClock();
  }

  async fadeOut(seconds: number): Promise<void> {
    const gain = this.destinationGain();
    const waitMs = Math.max(0.01, seconds) * 1000;
    if (!gain) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
      return;
    }
    const context = getAudioContext();
    const at = context.currentTime;
    gain.gain.cancelScheduledValues(at);
    gain.gain.setValueAtTime(gain.gain.value, at);
    gain.gain.linearRampToValueAtTime(0, at + Math.max(0.01, seconds));
    await new Promise((resolve) => setTimeout(resolve, waitMs + 20));
  }

  restoreMaster(): void {
    const gain = this.destinationGain();
    if (!gain) return;
    const context = getAudioContext();
    gain.gain.cancelScheduledValues(context.currentTime);
    gain.gain.setValueAtTime(1, context.currentTime);
  }

  async audition(model: MonoModel, degree: number, midi?: number): Promise<void> {
    await this.init();
    const noteMidi = midi ?? degreeToMidi(model, degree);
    const synth = model.synth;
    const duration = Math.max(0.12, synth.decay + 0.12);
    const value: Record<string, unknown> = {
      s: synth.wave,
      freq: midiToFreq(noteMidi, model.a4, model.detuneCents),
      attack: 0.005,
      decay: Math.max(0.03, synth.decay),
      sustain: 0,
      release: 0.03,
      cutoff: synth.cutoff,
      resonance: synth.resonance,
      lpenv: synth.envMod,
      distort: synth.distort,
      gain: synth.gain,
    };
    const context = getAudioContext();
    await superdough(value, context.currentTime + 0.02, duration, this.bpm / 240);
  }

  dispose(): void {
    if (this.raf !== null) cancelAnimationFrame(this.raf);
    this.raf = null;
    this.hush();
    this.cycleListeners.clear();
    this.latencyListeners.clear();
  }

  private destinationGain(): GainNode | null {
    if (!this.repl) return null;
    const controller = getSuperdoughAudioController();
    return controller.output.destinationGain;
  }

  private outputLatencyMs(): number {
    if (!this.repl) return 0;
    try {
      const context = getAudioContext();
      const latency = context.outputLatency ?? context.baseLatency ?? 0;
      return Math.max(0, latency * 1000);
    } catch {
      return 0;
    }
  }

  /** Absolute cycle position; keeps counting across hush()/restart. */
  private readClock(): number {
    if (!this.repl) return this.cycleOffset;
    const raw = this.repl.scheduler.now();
    if (raw + 0.001 < this.lastRaw) this.cycleOffset += this.lastRaw;
    this.lastRaw = raw;
    return raw + this.cycleOffset;
  }

  private startClock(): void {
    if (this.raf !== null || typeof requestAnimationFrame !== "function") return;
    const loop = (time: number) => {
      this.tick(time);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  private tick(time: number): void {
    const now = this.readClock();
    if (time - this.lastEmit >= 50) {
      this.lastEmit = time;
      const cycle = Math.floor(now);
      const pos = now - cycle;
      for (const listener of this.cycleListeners) listener(cycle, pos);
    }
    this.checkLatency(now);
  }

  private checkLatency(now: number): void {
    const pending = this.pendingLatency;
    if (!pending || now < pending.targetCycle) return;
    this.pendingLatency = null;
    const detectedMs = nowMs() - pending.tapPerf;
    const sample: LatencySample = {
      mode: pending.mode,
      tapCycle: pending.tapCycle,
      targetCycle: pending.targetCycle,
      scheduledMs: pending.scheduledMs,
      detectedMs,
      audibleMs: detectedMs + pending.outputLatencyMs,
      outputLatencyMs: pending.outputLatencyMs,
      at: Date.now(),
    };
    this.lastLatencySample = sample;
    console.log(
      `[BEAST latency] tap→audible-onset ≈ ${sample.audibleMs.toFixed(0)} ms ` +
        `(quantize ${sample.scheduledMs.toFixed(0)} ms, detected ${sample.detectedMs.toFixed(0)} ms, ` +
        `output ${sample.outputLatencyMs.toFixed(0)} ms, mode ${sample.mode}, cycles ` +
        `${sample.tapCycle.toFixed(2)}→${sample.targetCycle.toFixed(2)})`,
    );
    for (const listener of this.latencyListeners) listener(sample);
  }
}

export type { Ev };
