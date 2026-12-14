import {
  evaluate,
  getAudioContext,
  getSuperdoughAudioController,
  hush as strudelHush,
  initAudio,
  initStrudel,
  samples,
  setMaxPolyphony,
  superdough,
  type WebRepl,
} from "@strudel/web";
import {
  claimAudioFocus,
  computePolyphonyHeadroom,
  createSoftLimiterCurve,
  registerAudioEngine,
} from "../audio/coordinator";
import type { MonoModel, Quantize } from "../state/types";
import { countProgramLayers } from "./composer";
import { degreeToMidi, midiToFreq } from "./visual/scale";
import { nextQuantizeCycle, onsetLatencyMs, clampBpm } from "./quantize";
import { nowMs, type LatencySample, type PendingLatency } from "./latency";
import { ensureAudioContext, resumeAudio, stopPlayback, suspendAudio } from "./audioTransport";
import { ensureReplGlobals } from "./replGlobals";
import { validateCode, type Ev, type ValidateResult } from "./validator";

export interface Engine {
  init(): Promise<void>;
  setBpm(bpm: number): void;
  apply(program: string, at: Quantize): Promise<void>;
  hush(): void;
  stop(): void;
  pause(): Promise<void>;
  resume(): Promise<void>;
  validate(code: string): Promise<ValidateResult>;
  onCycle(cb: (cycle: number, pos: number) => void): () => void;
  loadSamples(map: Record<string, string[]> | string): Promise<void>;
}

export type { LatencySample } from "./latency";

/** Extra members the Play screen needs; the spec Engine contract stays intact. */
export interface PlayEngine extends Engine {
  isReady(): boolean;
  nowCycle(): number;
  markTap(): void;
  lastLatency(): LatencySample | null;
  onLatency(cb: (sample: LatencySample) => void): () => void;
  fadeOut(seconds: number): Promise<void>;
  restoreMaster(): void;
  audition(model: MonoModel, degree: number, midi?: number): Promise<void>;
  ensureRunning?(): Promise<void>;
  dispose(): void;
}

interface QueuedApply {
  program: string;
  at: Quantize;
  mark: { perf: number; cycle: number } | null;
  resolvers: Array<{ resolve: () => void; reject: (err: unknown) => void }>;
}

const HIGH_POLYPHONY_LIMIT = 512;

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
  private paused = false;
  private tapMark: { perf: number; cycle: number } | null = null;
  private pendingLatency: PendingLatency | null = null;

  // Serialized latest-wins apply queue so rapid multi-pad taps NEVER run concurrent
  // Strudel evaluate() calls that race on shared pPatterns / hush() closure state.
  private evalRunning = false;
  private queuedApply: QueuedApply | null = null;
  private masterChainPatched = false;
  private currentHeadroomGain = 1;
  private unregisterCoordinator: (() => void) | null = null;

  constructor() {
    this.unregisterCoordinator = registerAudioEngine("strudel", () => this.stop());
  }

  init(): Promise<void> {
    if (this.initializing) return this.initializing;
    this.initializing = (async () => {
      ensureReplGlobals();
      // initStrudel() creates the AudioContext synchronously; call initAudio()
      // before the first await so resume() runs inside the user gesture (iOS).
      const strudelReady = initStrudel();
      const audioReady = initAudio();
      const repl = await strudelReady;
      this.repl = repl;
      // Raise Superdough's polyphony ceiling so stacking 8-20 pads never triggers
      // FIFO voice-stealing that silently ramps active stems down to 0.
      try {
        setMaxPolyphony(HIGH_POLYPHONY_LIMIT);
      } catch {
        // ignore if unsupported in mocked test env
      }
      repl.setCps(this.bpm / 240);
      await audioReady;
      this.installMasterLimiter();
      this.startClock();
    })();
    return this.initializing;
  }

  /**
   * Insert a transparent mastering limiter + soft-clip safety ceiling on Superdough's
   * output bus so layering many pads stays clean and never trips OS/hardware ducking.
   */
  private installMasterLimiter(): void {
    if (this.masterChainPatched || !this.repl) return;
    try {
      const gain = this.destinationGain();
      const ctx = getAudioContext();
      if (!gain || !ctx || typeof ctx.createDynamicsCompressor !== "function") return;

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -3;
      comp.knee.value = 12;
      comp.ratio.value = 3.2;
      comp.attack.value = 0.006;
      comp.release.value = 0.12;

      const limiter = ctx.createWaveShaper();
      limiter.curve = createSoftLimiterCurve(1024);
      limiter.oversample = "2x";

      gain.disconnect();
      gain.connect(comp);
      comp.connect(limiter);
      limiter.connect(ctx.destination);
      this.masterChainPatched = true;
    } catch {
      // Fallback safely to default Superdough output if mocked/unsupported
    }
  }

  private updateHeadroomForProgram(program: string): void {
    const layers = countProgramLayers(program);
    const nextGain = computePolyphonyHeadroom(layers, 0.42);
    this.currentHeadroomGain = nextGain;
    const gain = this.destinationGain();
    if (!gain) return;
    try {
      const ctx = getAudioContext();
      gain.gain.setTargetAtTime(nextGain, ctx.currentTime, 0.025);
    } catch {
      // ignore
    }
  }

  isReady(): boolean {
    return this.repl !== null;
  }

  setBpm(bpm: number): void {
    this.bpm = clampBpm(bpm);
    this.repl?.setCps(this.bpm / 240);
  }

  apply(program: string, at: Quantize): Promise<void> {
    const mark = this.tapMark;
    this.tapMark = null;

    if (program.trim() !== "silence") {
      claimAudioFocus("strudel");
    }

    return new Promise<void>((resolve, reject) => {
      if (this.queuedApply) {
        // Coalesce rapid intermediate taps: resolve superseded callers cleanly
        // and evaluate only the latest desired multi-pad program next.
        const prev = this.queuedApply;
        this.queuedApply = {
          program,
          at,
          mark: mark ?? prev.mark,
          resolvers: [...prev.resolvers, { resolve, reject }],
        };
      } else {
        this.queuedApply = {
          program,
          at,
          mark,
          resolvers: [{ resolve, reject }],
        };
      }

      if (!this.evalRunning) {
        void this.drainApplyQueue();
      }
    });
  }

  private async drainApplyQueue(): Promise<void> {
    if (this.evalRunning) return;
    this.evalRunning = true;
    try {
      while (this.queuedApply) {
        const batch = this.queuedApply;
        this.queuedApply = null;
        try {
          await this.executeApply(batch.program, batch.at, batch.mark);
          for (const r of batch.resolvers) r.resolve();
        } catch (err) {
          for (const r of batch.resolvers) r.reject(err);
        }
      }
    } finally {
      this.evalRunning = false;
    }
  }

  private async executeApply(
    program: string,
    at: Quantize,
    mark: { perf: number; cycle: number } | null,
  ): Promise<void> {
    const tapPerf = mark?.perf ?? nowMs();
    const tapCycle = mark?.cycle ?? this.nowCycle();
    await this.ensureRunning();
    this.updateHeadroomForProgram(program);
    await evaluate(program, true);
    if (!mark) return;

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

  async ensureRunning(): Promise<void> {
    if (this.paused) return;
    await this.init();
    await ensureAudioContext();
  }

  hush(): void {
    this.pendingLatency = null;
    if (this.repl) strudelHush();
  }

  stop(): void {
    this.paused = false;
    this.pendingLatency = null;
    this.tapMark = null;
    if (this.queuedApply) {
      const pending = this.queuedApply;
      this.queuedApply = null;
      for (const r of pending.resolvers) r.resolve();
    }
    stopPlayback(this.repl);
    this.lastRaw = 0;
    this.cycleOffset = 0;
    this.lastEmit = 0;
    for (const listener of this.cycleListeners) listener(0, 0);
  }

  async pause(): Promise<void> {
    if (!this.repl || this.paused) return;
    this.paused = await suspendAudio();
  }

  async resume(): Promise<void> {
    if (!this.paused) return;
    this.paused = !(await resumeAudio());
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
    gain.gain.setValueAtTime(this.currentHeadroomGain, context.currentTime);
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
    this.unregisterCoordinator?.();
    this.unregisterCoordinator = null;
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
